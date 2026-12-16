const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Data, load, query, ok } = require('./helpers.cjs');
const info = require('../info.json');
const service = { serviceMode: 'llamaParse', llamaParseApiKey: 'fixture-key' };
const api = 'https://api.cloud.llamaindex.ai/api/v2/parse';
const job = { id: 'job-1', status: 'COMPLETED' };
const page = items => ({ page_number: 1, success: true, page_width: 1000, page_height: 500, items });
const parse = data => load().module('llamaparse').parse(data);
const body = rows => rows.map(r => r.text).join('\n');
const box = { x: 100, y: 25, w: 300, h: 40 };

// Decode the actual bytes from Bob's $data shim rather than constructing a
// second multipart body in the test, which could mask a missing form field.
async function decodeUpload(post, image, name = 'capture.png', mime = 'image/png') {
  assert.equal(post.files, undefined);
  assert.ok(post.body instanceof Data);
  assert.match(post.header['Content-Type'], /^multipart\/form-data; boundary=/);
  const form = await new Response(post.body.bytes, {headers:{'Content-Type':post.header['Content-Type']}}).formData();
  assert.deepEqual([...form.keys()], ['configuration','file']);
  const file = form.get('file');
  assert.equal(file.name, name);
  assert.equal(file.type, mime);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), image.bytes);
  assert.equal(typeof form.get('configuration'), 'string');
  return JSON.parse(form.get('configuration'));
}

test('v2 uses a single native file upload, no Base64 copy, then bounded same-origin reads', async () => {
  const p = load(service), q = query();
  q.value.image.toBase64 = () => { throw Error('unnecessary encoding'); };
  p.ocr(q.value, q.done);
  const post = p.requests[0];
  assert.equal(post.url, api + '/upload');
  assert.equal(post.method, 'POST');
  assert.equal(post.header.Authorization, 'Bearer fixture-key');
  assert.deepEqual(await decodeUpload(post,q.value.image),{tier:'cost_effective',version:'latest',disable_cache:true});
  post.handler(ok({ ...job, status:'PENDING', url:'https://untrusted.example/' }));
  post.handler(ok(job));
  p.advance(350);
  const get = p.requests[1];
  assert.equal(get.url, api + '/job-1?expand=items,markdown');
  assert.equal(get.header.Authorization, 'Bearer fixture-key');
  assert.equal(get.header['Content-Type'],undefined);
  assert.equal(get.body, undefined);
  assert.ok(get.timeout < post.timeout);
  get.handler(ok({ job:{ ...job, status:'RUNNING' } }));
  p.advance(525);
  const done = ok({ job, items:{ pages:[page([{ type:'text', value:'OCR 123', bbox:[box] }])] } });
  p.requests[2].handler(done); p.requests[2].handler(done);
  assert.deepEqual(p.requests.map(r => r.method), ['POST','GET','GET']);
  assert.equal(q.completions.length, 1);
  assert.equal(q.completions[0].result.texts[0].text, 'OCR 123');
  assert.equal(q.value.cancelSignal.size, 0);
  assert.equal(p.timers.size, 0);
});

test('legacy selections and slim package use only a new secure key and never inherit the endpoint', () => {
  const options = { serviceMode:'openDocRouter', openDocRouterBaseUrl:'https://old.example',
    openDocRouterApiKey:'old-key', cloudApiKey:'unrelated', openDocRouterModel:'legacy' };
  const menu = info.options.find(o => o.identifier === 'serviceMode');
  assert.equal(menu.menuValues.find(m => m.title === 'LlamaParse').value, options.serviceMode);
  assert.equal(info.options.find(o => o.identifier === 'llamaParseApiKey').textConfig.type,'secure');
  for (const llamaParseApiKey of ['', 'Bearer old-key', 'bad\nkey', 'ODRUSER99']) {
    const p = load({ ...options, llamaParseApiKey }), q = query(); p.ocr(q.value, q.done);
    assert.equal(p.requests.length, 0);
    assert.match(q.completions[0].error.message, /Llama Cloud/);
  }
  for (const slim of [false,true]) {
    const opts = { ...options, llamaParseApiKey:'Bearer new-key' };
    if (slim) delete opts.serviceMode;
    const saved = JSON.stringify(opts);
    const p = load(opts, {}, slim ? { $info:{ identifier:info.identifier + '.openDocRouter' } } : {}), q = query();
    p.ocr(q.value, q.done);
    assert.equal(p.requests[0].url, api + '/upload');
    assert.equal(p.requests[0].header.Authorization, 'Bearer new-key');
    assert.doesNotMatch(JSON.stringify(p.requests), /old-key|unrelated|legacy|old\.example/);
    assert.equal(JSON.stringify(opts), saved);
  }
});

test('Agentic validation includes the exact built-in sample and the JSON configuration together', async () => {
  const p=load({...service,llamaParseTier:'agentic'});
  p.validate(()=>{});
  assert.equal(p.requests.length,1);
  const image=new Data(require('node:fs').readFileSync(require.resolve('../ocr-sample.png')));
  assert.deepEqual(await decodeUpload(p.requests[0],image),{
    tier:'agentic',version:'latest',disable_cache:true,processing_options:{ocr_parameters:{languages:['en']}},
  });
  assert.equal(info.options.find(o=>o.identifier==='llamaParseTier').menuValues.find(v=>v.value==='agentic').title.includes('Agentic ·'),true);
  p.requests[0].handler(ok({detail:'configuration field is required for multipart requests.'},400));
  assert.equal(p.requests.length,1);
});

test('only explicit reuse can opt in to cached processing', async () => {
  for (const policy of ['fresh','reuse','bad']) {
    const p=load({...service,llamaParseCache:policy}),q=query(); p.ocr(q.value,q.done);
    assert.equal((await decodeUpload(p.requests[0],q.value.image)).disable_cache,policy!=='reuse');
  }
});

test('explicit language hints map both Chinese scripts and preserve automatic detection', async () => {
  for (const [from,expected] of [['auto',undefined],['zh-Hans',['ch_sim','en']],['zh-Hant',['ch_tra','en']],['ja',['ja','en']],['en',['en']]]) {
    const p=load(service),q=query();q.value.from=from;p.ocr(q.value,q.done);
    const config=await decodeUpload(p.requests[0],q.value.image);
    assert.deepEqual(config.processing_options?.ocr_parameters.languages,expected);
  }
});

test('PDF page range is nested; every tier keeps original file and MIME', async () => {
  for (const tier of ['fast','cost_effective','agentic','agentic_plus']) {
    const p = load({ ...service, llamaParseTier:tier, openDocRouterMaxPages:'12' });
    const q = query(new Data('%PDF-1.7\nfixture')); p.ocr(q.value,q.done);
    const r = p.requests[0];
    assert.deepEqual(await decodeUpload(r,q.value.image,'capture.pdf','application/pdf'),
      {tier,version:'latest',disable_cache:true,page_ranges:{max_pages:12}});
  }
});

test('bad tier, page limits, oversized input and invalid file fail before submission', () => {
  for (const extra of [{llamaParseTier:'custom'},{openDocRouterMaxPages:'201'},{openDocRouterMaxPages:'2.5'}]) {
    const p=load({...service,...extra}),q=query(); p.ocr(q.value,q.done);
    assert.equal(p.requests.length,0); assert.ok(q.completions[0].error);
  }
  const huge = new Data('test'); Object.defineProperty(huge, 'length', {value:31*1024*1024});
  for (const file of [huge,new Data('not an image')]) {
    const p=load(service),q=query(file); p.ocr(q.value,q.done);
    assert.equal(p.requests.length,0); assert.ok(q.completions[0].error);
  }
});

test('host without length/readUInt8 uses one size fallback, still uploads original bytes', async () => {
  const p=load(service),q=query(),img=q.value.image;
  Object.defineProperty(img,'length',{value:undefined}); img.readUInt8=undefined;
  let encoded=0; img.toBase64=()=>{encoded++;return img.bytes.toString('base64');};
  p.ocr(q.value,q.done);
  assert.equal(encoded,1); await decodeUpload(p.requests[0],img);
});

test('page unit boxes, reading order, nested regions, literal text, table cells and code survive once', () => {
  const items = [
    {type:'header',items:[{ type:'heading',value:'标题',bbox:[box] }]},
    {type:'text',value:'正文第一行\n正文第二行',bbox:[{x:200,y:100,w:500,h:90}]},
    {type:'list',md:'not a second copy',items:[{type:'text',value:'重复'},{type:'text',value:'重复'}]},
    {type:'image',caption:'photo',url:'https://example.com/image'},
    {type:'code',value:'    # comment\n\t<button>literal</button> [Icon]'},
    {type:'table',rows:[['名称','数量','金额'],['A-100',0,'42.50'],['B',null,1]],md:'duplicate'},
    {type:'link',text:'next',url:'https://example.com/'},
    {type:'footer',items:[{type:'text',value:'## code __init__ XY-Z100 O0 Il1 - – —'}]},
  ];
  const rows = parse({items:{pages:[page(items)]},markdown:{pages:[{page_number:1,markdown:'duplicate'}]}});
  assert.equal(body(rows),'标题\n正文第一行\n正文第二行\n重复\n重复\n    # comment\n\t<button>literal</button> [Icon]\n名称\t数量\t金额\nA-100\t0\t42.50\nB\t\t1\nnext\n## code __init__ XY-Z100 O0 Il1 - – —');
  assert.equal(rows[0].boundingBox.points[0].x,.1);
  assert.equal(rows[1].boundingBox.points[2].y,.38);
});

test('multiple, rotated, invalid, or unscaled boxes never cause fabricated overlays', () => {
  for (const bbox of [[box,box],[{...box,r:30}],[{...box,x:NaN}],[{...box,x:999}],[{...box,h:-1}],null]) {
    const rows=parse({items:{pages:[page([{type:'code',value:'    <td>literal</td>',bbox}])]}});
    assert.equal(body(rows),'    <td>literal</td>'); assert.equal(rows[0].boundingBox,undefined);
  }
  assert.equal(parse({items:{pages:[{...page([{type:'text',value:'hi',bbox:[box]}]),page_width:0}]}})[0].boundingBox,undefined);
});

test('multi-page fallback joins by page number without overlaying pages or dropping headings and hashes', () => {
  const rows=parse({items:{pages:[page([{type:'text',value:'One',bbox:[box]}])]},markdown:{pages:[
    {page_number:2,header:'top',markdown:'## 管理Notion笔记\n普通文字\n### 第二行\n##NoSpace\n#123\n# 标题',footer:'bottom'},
    {page_number:1,markdown:'One'},
  ]}});
  assert.equal(body(rows),'One\n\ntop\n管理Notion笔记\n普通文字\n第二行\n##NoSpace\n#123\n标题\nbottom');
  assert.ok(rows.every(t=>!t.boundingBox));
});

test('failed, missing or duplicate pages never become partial OCR success', () => {
  const good=page([{type:'text',value:'one'}]);
  for (const pages of [[good,{page_number:2,success:false,error:'failed'}],[good,good],[{...good,page_number:2}],[null],[],[page([{}])]])
    assert.throws(()=>parse({items:{pages}}), /LlamaParse/);
  assert.throws(()=>parse({items:{pages:[good]},markdown:{pages:[{page_number:1,success:false}]}}),/第 1 页/);
});

test('cancel and timeout dispose timers; duplicate or late callbacks cannot restart polling', () => {
  for (const cancel of [true,false]) {
    const p=load({...service,requestTimeoutSec:'5'}),q=query(); p.ocr(q.value,q.done);
    p.requests[0].handler(ok({...job,status:'RUNNING'}));
    if(cancel)q.value.cancelSignal.send(); else p.advance(5000);
    p.requests[0].handler(ok(job)); p.advance(10000);
    assert.equal(p.requests.length,1); assert.equal(p.timers.size,0); assert.equal(q.value.cancelSignal.size,0);
    assert.equal(q.completions.length,1); assert.match(q.completions[0].error.message,cancel?/取消/:/超时/);
  }
});

test('invalid IDs and terminal failures cannot redirect credentials, retry or become empty success', () => {
  for(const data of [{...job,id:'../bad'},{...job,id:'https://bad.example'}, {}, ...['FAILED','CANCELLED','UNKNOWN'].map(status=>({...job,status}))]) {
    const p=load(service),q=query();p.ocr(q.value,q.done);p.requests[0].handler(ok(data));
    assert.equal(p.requests.length,1);assert.ok(q.completions[0].error);assert.equal(p.timers.size,0);
  }
  for(const data of [{job:{...job,id:'other'}},{job:{...job,status:'FAILED'}},{job},{job,items:{pages:[page([{type:'image',caption:'generated'}])]}}]) {
    const p=load(service),q=query();p.ocr(q.value,q.done);p.requests[0].handler(ok(job));p.requests[1].handler(ok(data));
    assert.equal(p.requests.length,2);assert.ok(q.completions[0].error);assert.equal(p.timers.size,0);
  }
});

test('non-success status never reuploads; useful HTTP classification without credential disclosure', () => {
  for(const code of [401,403,422,429,503]) {
    const p=load({...service,llamaParseApiKey:' Bearer fixture-key '}),q=query();p.ocr(q.value,q.done);
    p.requests[0].handler(ok({message:'rejected fixture-key'},code));
    assert.equal(p.requests.length,1); const e=q.completions[0].error;
    assert.equal(e.addition.statusCode,code); assert.doesNotMatch(e.message,/fixture-key/);
  }
});

test('validation waits for parsed sample, not upload success or a job ID', () => {
  const exact='AZURE OCR TEST 123\nInvoice total: 42.50 EUR\nJK-LLM-OCR 2026';
  for (const value of [exact,exact.replace('42.50','42.60'),'OCR 123','wrong']) {
    const p=load(service),answers=[]; p.validate(v=>answers.push(v));
    p.requests[0].handler(ok(job)); assert.equal(answers.length,0);
    p.requests[1].handler(ok({job,items:{pages:[page([{type:'text',value}])]}}));
    assert.equal(answers.length,1); assert.equal(answers[0].result,value===exact);
  }
});

test('LlamaParse upload error detail is surfaced without revealing the API key', () => {
  const p=load({...service,llamaParseApiKey:'fixture-secret-value'}),q=query();p.ocr(q.value,q.done);
  p.requests[0].handler(ok({detail:'File must have a filename. fixture-secret-value'},400));
  assert.equal(q.completions[0].error.type,'api');
  assert.match(q.completions[0].error.message,/File must have a filename/);
  assert.match(q.completions[0].error.message,/上传失败（HTTP 400）/);
  assert.doesNotMatch(JSON.stringify(q.completions),/fixture-secret-value/);
});

test('LlamaParse validation arrays and raw errors omit rejected inputs, credentials and URLs', () => {
  const detail=[{msg:'Invalid project: https://example.org/path?key=hidden-value',input:'hidden-input'}];
  for (const response of [ok({detail},422),ok(JSON.stringify({detail}),400),
    {...ok(null,400),rawData:new Data(JSON.stringify({detail}))}]) {
    const p=load(service),q=query();p.ocr(q.value,q.done);
    p.requests[0].handler(ok(job));p.requests[1].handler(response);
    assert.match(q.completions[0].error.message,/查询失败.*Invalid project/);
    assert.doesNotMatch(JSON.stringify(q.completions),/example\.org|hidden-value|hidden-input/);
    assert.equal(p.requests.length,2);
  }
});
