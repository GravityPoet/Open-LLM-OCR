const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, query, ok, visibleText } = require('./helpers.cjs');
const defaults = {
  serviceMode:'providerCloud', cloudBaseUrl:'https://openrouter.ai/api/v1',
  cloudApiKey:'fixture-key', cloudModel:'meta/muse-ember-1.1', haikuSpeed:'fast',
};
const sample = [
  '文件 File', '    打开 Open', '    打开 Open', '', '订单编号：XY-Z100',
  '项目\t数量\t金额', 'Alpha-1\t2\t42.50', 'Beta-2\t3\t18.00', '',
  'def total(a, b):', '    if a > 0:', '        return a - b', '    return 0', '',
  'ID: A0B1-2026 / v2.05', '原文：不合并，不改写。',
].join('\n');
function run(text, extra = {}, fields = {}) {
  const p=load({...defaults,...extra}), q=query();
  p.ocr(q.value,q.done);
  assert.equal(p.requests.length,1);
  const request=p.requests[0];
  const content=request.body.response_format ? JSON.stringify({lines:text.split(/\r?\n/)}) : text;
  request.handler(ok({choices:[{message:{content},finish_reason:'stop',...fields}]}));
  assert.equal(q.completions.length,1);
  assert.equal(p.requests.length,1);
  assert.equal(p.timers.size,0);
  return {request, ...q.completions[0]};
}
test('OpenRouter faithful output only separates real blocks, including repeated indented labels',()=>{
  for (const cloudModel of ['meta/muse-ember-1.1','anthropic/claude-haiku-5.5','other/vision']) {
    const {result}=run(sample.replace(/\n/g,'\r\n'),{cloudModel});
    assert.equal(result.texts,undefined);
    assert.equal(result.regionInfos.length,4);
    assert.equal(visibleText(result),sample);
    assert.deepEqual(Array.from(result.regionInfos,r=>r.paragraphInfos.length),[1,1,1,1]);
    assert.deepEqual(Array.from(result.regionInfos,r=>r.paragraphInfos[0].texts[0].text.split('\n').length),[3,4,4,2]);
    assert.equal(result.from,'en');
    assert.doesNotMatch(JSON.stringify(result),/boundingBox/);
  }
});
test('15 adjacent OCR labels remain 15 lines even when the host double-spaces paragraphs',()=>{
  const rows=Array.from({length:15},(_,i)=>'Check item '+i);
  rows[8]=rows[3];
  const {result}=run(rows.join('\n'));
  assert.equal(result.regionInfos.length,1);
  assert.equal(result.regionInfos[0].paragraphInfos.length,1);
  assert.equal(result.regionInfos[0].paragraphInfos[0].texts.length,1);
  assert.equal(visibleText(result),rows.join('\n'));
  assert.equal(visibleText(result).split('\n').length,15);
});
test('Ember fast uses one low-effort deterministic Chat call, no loss of image detail or output cap',()=>{
  const {request}=run('识别'); const b=request.body;
  assert.equal(request.url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(b.temperature,0);
  assert.equal(b.response_format.type,'json_schema');
  assert.equal(b.response_format.json_schema.strict,true);
  assert.equal(b.response_format.json_schema.schema.properties.lines.items.type,'string');
  assert.equal(b.reasoning.effort,'low'); assert.equal(b.reasoning.exclude,true);
  assert.equal(b.provider.sort,'latency'); assert.equal(b.max_tokens,undefined);
  assert.equal(b.messages[1].content[1].image_url.detail,'high');
  assert.equal(b.messages[1].content[1].image_url.url,'data:image/png;base64,'+query().value.image.toBase64());
  const prompt=b.messages[0].content+b.messages[1].content[0].text;
  assert.ok(Buffer.byteLength(prompt)<599);
  assert.match(prompt,/ASCII/);assert.match(prompt,/缩进|indent/i);assert.match(prompt,/制表符|tab/i);
});
test('OpenRouter settings stay local to the route; respect custom prompts, models and layout modes',()=>{
  for (const extra of [{cloudBaseUrl:'https://openrouter.ai.example.org/api/v1'},
    {cloudBaseUrl:'https://openrouter.ai/other/v1'}, {cloudBaseUrl:'https://local.example/v1'},
    {cloudPrompt:'只输出标题。'}, {cloudLayout:'reading'}]) {
    const {request,result}=run('a\nb',extra);
    assert.equal(result.texts.length,2);
    assert.equal(request.body.temperature,undefined);assert.equal(request.body.response_format,undefined);
    assert.equal(request.body.reasoning?.exclude,undefined);
  }
  assert.equal(run('a\nb',{cloudLayout:'structured'}).result.regionInfos[0].paragraphInfos.length,2);
  assert.equal(run('x',{haikuSpeed:'quality'}).request.body.reasoning,undefined);
  assert.equal(run('x',{cloudModel:'other/vision'}).request.body.temperature,undefined);
  assert.equal(run('x',{cloudModel:'PaddlePaddle/PaddleOCR-VL-1.5'}).request.body.messages[0].content[1].text,'OCR:');
  const responses=run('a\nb',{cloudBaseUrl:defaults.cloudBaseUrl+'/responses'});
  assert.equal(responses.request.body.reasoning.exclude,undefined);
  assert.equal(responses.request.body.response_format,undefined);
  assert.equal(visibleText(responses.result),'a\nb');
});
test('preserve code, blank rows and non-ASCII punctuation; do not guess OCR substitutions or line boundaries',()=>{
  const raw='单号 A-B / x–y / 2025—2026\n\n\n    __init__()<br>\n\treturn a - b\n\n1000  1000';
  assert.equal(visibleText(run(raw).result),raw);
  const table='表头\n|商品|数量|\n|---|---|\n|甲|2|\n\n末尾';
  assert.equal(visibleText(run(table).result),table);
  assert.equal(visibleText(run(table,{cloudModel:'other/vision'}).result),'表头\n商品\t数量\n甲\t2\n\n末尾');
  assert.equal(run('原文   不猜拆').result.texts[0].text,'原文   不猜拆');
});
test('invalid rows, truncated JSON and missing lines never escape as flattened text or cause replay',()=>{
  for (const content of ['not JSON','{"lines":["a"','{"lines":["a",null]}','{"rows":["not lines"]}','{"lines":[]}',JSON.stringify({lines:Array(20001).fill('A')})]) {
    const p=load(defaults),q=query();p.ocr(q.value,q.done);
    p.requests[0].handler(ok({choices:[{message:{content},finish_reason:'stop'}]}));
    assert.equal(p.requests.length,1);assert.equal(q.completions.length,1);
    assert.ok(q.completions[0].error);assert.equal(q.completions[0].result,undefined);
  }
});
test('OpenRouter provider truncation cannot pass as a complete transcription',()=>{
  for (const native_finish_reason of ['MAX_TOKENS','length','max_tokens','content_filter']) {
    const output=run('partial',{}, {native_finish_reason});
    assert.ok(output.error);assert.equal(output.result,undefined);
  }
  assert.equal(run('OK',{}, {native_finish_reason:'STOP'}).result.texts[0].text,'OK');
});
