const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,query}=require('./helpers.cjs');
const pairs=[
  ['https://openrouter.ai/api/v1','deepseek/deepseek-v4.1-flash-1017','reasoning'],
  ['https://api.fireworks.ai/inference/v1','accounts/fireworks/models/deepseek-v4p1-flash-1017','reasoning_effort'],
];
test('model-neutral speed setting never disables Ember 1.1 or changes image detail',()=>{
  const speed=require('../info.json').options.find(o=>o.identifier==='haikuSpeed');
  assert.doesNotMatch([speed.title,speed.desc,...speed.menuValues.map(o=>o.title)].join(' '),/Haiku|关闭思考/i);
  for(const cloudModel of ['muse-ember-1.1','ember1.1','muse/ember1.1','meta/muse-ember-1.1']){
    for(const haikuSpeed of ['balanced','fast','quality']){
      for(const cloudBaseUrl of ['https://openrouter.ai/api/v1','https://example.org/v1/chat/completions','https://example.org/v1/responses']){
        const p=load({serviceMode:'providerCloud',cloudBaseUrl,cloudApiKey:'fixture-key',cloudModel,haikuSpeed}),q=query();p.ocr(q.value,q.done);
        assert.equal(p.requests.length,1); const b=p.requests[0].body;
        const level=haikuSpeed==='quality'?undefined:'low';
        assert.equal(b.reasoning?.enabled,undefined);
        if(cloudBaseUrl.endsWith('/completions'))assert.equal(b.reasoning_effort,level);
        else assert.equal(b.reasoning?.effort,level);
        assert.equal(b.provider?.sort,haikuSpeed==='fast'&&cloudBaseUrl.includes('openrouter.ai')?'latency':undefined);
        assert.equal(b.messages?b.messages[1].content[1].image_url.detail:b.input[0].content[1].detail,'high');
      }
    }
  }
});
function request(base,model,prompt){
  const p=load({serviceMode:'providerCloud',cloudBaseUrl:base,cloudApiKey:'fixture-key',cloudModel:model,cloudPrompt:prompt});
  const q=query();p.ocr(q.value,q.done);return p.requests[0];
}
test('default OCR disables extra thinking only on the two verified DeepSeek routes',()=>{
  for(const [url,model,field] of pairs){
    const r=request(url,model);
    if(field==='reasoning')assert.equal(r.body.reasoning.enabled,false);
    else assert.equal(r.body.reasoning_effort,'none');
    assert.equal(r.body.messages[1].content[1].image_url.detail,'high');
    assert.equal(r.body.max_tokens,undefined);
    assert.equal(r.body.max_completion_tokens,undefined);
    assert.equal(r.body.temperature,undefined);
  }
});
test('custom OCR instructions retain provider reasoning defaults',()=>{
  for(const [url,model] of pairs){
    const r=request(url,model,'我的自定义识别要求');
    assert.equal(r.body.messages[0].content,'我的自定义识别要求');
    assert.equal(r.body.reasoning,undefined);
    assert.equal(r.body.reasoning_effort,undefined);
  }
});
test('unverified providers and models do not receive a guessed thinking parameter',()=>{
  for(const [url,model] of [
    ['https://api.chordvox.com/cliproxy/v1','gpt-6.1-terra'],
    ['https://api.chordvox.com/cliproxy/v1','gpt-6.1-sol'],
    ['https://api.chordvox.com/cliproxy/v1','gpt-6-luna'],
    ['https://other.example/v1','deepseek/deepseek-v4.1-flash-1017'],
    ['https://openrouter.ai/api/v1','some/other-model'],
  ]){
    const r=request(url,model);
    assert.equal(r.body.reasoning,undefined);
    assert.equal(r.body.reasoning_effort,undefined);
  }
});
