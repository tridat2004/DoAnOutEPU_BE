require('reflect-metadata');
const {test}=require('node:test');const assert=require('node:assert/strict');
const {contentVersion,validateSuggestions}=require('../src/modules/ai-assignment/task-skills.service');
test('content hash ignores unrelated task changes and detects text changes',()=>{
 assert.equal(contentVersion({title:'Login',description:null}),contentVersion({title:'Login',description:null,status:'done'}));
 assert.notEqual(contentVersion({title:'Login',description:null}),contentVersion({title:'Logout',description:null}));
});
test('agent task skill suggestions must contain unique catalog IDs and integer levels',()=>{
 const catalog=[{id:'a',name:'Authentication'}];
 assert.deepEqual(validateSuggestions({skills:[{skillId:'a',level:3}]},catalog),[{skillId:'a',level:3}]);
 for(const skills of [[null],[{skillId:'fake',level:3}],[{skillId:'a',level:6}],[{skillId:'a',level:3.5}],[{skillId:'a',level:3},{skillId:'a',level:3}]]){
  assert.throws(()=>validateSuggestions({skills},catalog));
 }
});
test('ranking concurrency failures become a reviewable conflict',async()=>{
 const {RecommendationService}=require('../src/modules/ai-assignment/recommendation.service');
 const service=new RecommendationService({transaction:async()=>{throw {code:'40001'}}},null,null,null,null);
 await assert.rejects(()=>service.recommendAssignee('p','t',{id:'u'}),e=>e.getStatus()===409);
});
test('malformed requirement arrays fail DTO validation without crashing',()=>{
 const {SaveTaskSkillsDto}=require('../src/modules/ai-assignment/task-skills.dto');
 const {plainToInstance}=require('class-transformer'),{validateSync}=require('class-validator');
 for(const skills of [[null],[{skillId:'bad',level:7}]]){
  const dto=plainToInstance(SaveTaskSkillsDto,{contentVersion:'a'.repeat(64),revision:0,skills});
  assert(validateSync(dto).length>0);
 }
});
