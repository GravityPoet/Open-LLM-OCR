const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,query}=require('./helpers.cjs');
const info=require('../info.json');
const defaults=Object.fromEntries(info.options.map(o=>[o.identifier,o.defaultValue]));
const shared={cloudBaseUrl:'https://openrouter.ai/api/v1',cloudApiKey:'vision-fixture',cloudModel:'meta/muse-ember-1.1'};

test('the selector and complete form use the same six provider groups',()=>{
  const [menu,...rest]=info.options;
  assert.equal(menu.identifier,'serviceMode');
  assert.equal(menu.defaultValue,'providerCloud');
  const config=load().module('config');
  assert.equal(config.serviceMode({},info.identifier),menu.defaultValue);
  assert.equal(config.serviceMode({cloudModel:'prebuilt-read',cloudApiKey:'old-ms'},info.identifier),'azure');
  assert.deepEqual(menu.menuValues.map(v=>v.value),['providerCloud','roboflow','azure','mistral','local','openDocRouter']);
  assert.equal(rest.pop().identifier,'requestTimeoutSec');
  assert.deepEqual([...new Set(rest.map(o=>o.title[0]))],['①','②','③','④','⑤','⑥']);
  const codes=rest.map(o=>o.title[0]);
  assert.deepEqual(codes,[...codes].sort());
  assert.deepEqual(rest.map(o=>o.identifier),[
    'cloudBaseUrl','cloudApiKey','cloudModel','cloudProtocol','cloudImageDetail','cloudLayout','haikuSpeed','cloudPrompt',
    'roboflowApiKey','roboflowModel','roboflowWorkflowId', 'azureEndpoint','azureApiKey',
    'mistralEndpoint','mistralApiKey','mistralModel','mistralCustomModel',
    'localServerUrl','textRecScoreThresh','useDocOrientationClassify','useDocUnwarping','useTextlineOrientation',
    'llamaParseApiKey','llamaParseTier','llamaParseCache','openDocRouterMaxPages',
  ]);
  assert.ok(rest.filter(o=>o.identifier.endsWith('ApiKey')).every(o=>o.textConfig.type==='secure'&&!o.defaultValue));
});
test('visual, Microsoft and Mistral do not mix dedicated credentials with the legacy pair',()=>{
  const opts={...defaults,...shared,azureEndpoint:'https://example.cognitiveservices.azure.com',azureApiKey:'ms-fixture',mistralApiKey:'mist-fixture',mistralModel:'custom',mistralCustomModel:'custom-ocr'};
  for(const [serviceMode,host,key,model] of [['providerCloud','openrouter.ai','vision-fixture',shared.cloudModel],['azure','example.cognitiveservices.azure.com','ms-fixture',undefined],['mistral','api.mistral.ai','mist-fixture','custom-ocr']]){
    const p=load({...opts,serviceMode}),q=query();p.ocr(q.value,q.done);assert.equal(p.requests.length,1);
    const req=p.requests[0];assert.equal(new URL(req.url).host,host);
    assert.equal(req.header['Ocp-Apim-Subscription-Key']||req.header.Authorization,'azure'===serviceMode?key:'Bearer '+key);
    assert.equal(req.body.model,model);
    for(const other of ['ms-fixture','mist-fixture','vision-fixture'].filter(k=>k!==key))assert.ok(!JSON.stringify(req).includes(other));
  }
});
test('a partial new connection cannot reuse a different service key or endpoint',()=>{
  for(const settings of [{serviceMode:'azure',azureApiKey:'new-ms'}, {serviceMode:'azure',azureEndpoint:'https://other.example'},
    {serviceMode:'mistral',mistralEndpoint:'https://other.example'}, {serviceMode:'mistral'}, {serviceMode:'azure'},
    {serviceMode:'mistral',mistralApiKey:'new-mist',mistralModel:'custom'},
    {serviceMode:'providerCloud',cloudBaseUrl:''},{serviceMode:'providerCloud',cloudModel:''}]){
    const p=load({...defaults,...shared,...settings}),q=query();p.ocr(q.value,q.done);
    assert.equal(p.requests.length,0);assert.equal(q.completions[0].error.type,'param');
  }
});
