require('reflect-metadata');
const {test}=require('node:test');const assert=require('node:assert/strict');
const {of,throwError}=require('rxjs');
const {plainToInstance}=require('class-transformer');const {validateSync}=require('class-validator');
const {ProjectDraftDto}=require('../src/modules/ai-assignment/project-draft.dto');
const {ProjectDraftService,validateProjectDraft}=require('../src/modules/ai-assignment/project-draft.service');
const good={objective:'Build app',scope:'Login only',tasks:[{title:'Build login',category:'Backend'}]};
test('draft rejects empty, oversized and invalid output',()=>{
 assert.deepEqual(validateProjectDraft(good),good);
 for(const value of [{...good,objective:' '},{...good,tasks:[]},{...good,tasks:[{title:'',category:'Backend'}]},{...good,tasks:Array(21).fill(good.tasks[0])}]) assert.throws(()=>validateProjectDraft(value));
});
test('input constraints reject blank ideas and invalid calendar dates',()=>{
 for(const data of [{name:' ',idea:'x'},{name:'App',idea:' '},{name:'App',idea:'x',startDate:'2026-02-30'}]) assert(validateSync(plainToInstance(ProjectDraftDto,data)).length>0);
});
test('active actor and date ordering required before model call',async()=>{
 const service=new ProjectDraftService({post:()=>{throw Error('must not call')}});
 await assert.rejects(()=>service.generate({name:'App',idea:'x'},{id:'u',isActive:false}),e=>e.getStatus()===403);
 await assert.rejects(()=>service.generate({name:'App',idea:'x',startDate:'2026-12-10',endDate:'2026-12-01'},{id:'u',isActive:true}),e=>e.getStatus()===400);
});
test('calls agent and wraps validated draft',async()=>{
 process.env.AI_AGENT_BASE_URL='http://agent.test';
 const service=new ProjectDraftService({post:(url,body)=>{assert.equal(url,'http://agent.test/api/v1/project-draft');assert.equal(body.name,'App');return of({data:good})}});
 assert.deepEqual((await service.generate({name:'App',idea:'x'},{id:'u',isActive:true})).data,good);
});
test('upstream errors map to actionable HTTP errors and release request slot',async()=>{
 process.env.AI_AGENT_BASE_URL='http://agent.test';
 for(const [error,status] of [[{code:'ECONNABORTED'},504],[{response:{status:429}},429],[{response:{status:503}},503],[{response:{status:500}},502]]){
  const service=new ProjectDraftService({post:()=>throwError(()=>({isAxiosError:true,...error}))});
  for(let attempt=0;attempt<2;attempt++) await assert.rejects(()=>service.generate({name:'App',idea:'x'},{id:'u',isActive:true}),e=>e.getStatus()===status);
 }
});
