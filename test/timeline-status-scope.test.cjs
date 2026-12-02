const test=require('node:test');
const assert=require('node:assert/strict');
const {TimelineService}=require('../dist/modules/timeline/timeline.service');
test('Timeline requests only statuses linked to the current project',async()=>{
 let options;
 const service=new TimelineService({find:async()=>[]},{findOne:async()=>({id:'project-a',name:'A',projectKey:'A'})},{find:async(query)=>{options=query;return [{id:'todo-a',name:'To Do',code:'todo-a',position:0}]}});
 const result=await service.getTimeline('project-a');
 assert.deepEqual(options.where,{boardColumns:{board:{project:{id:'project-a'}}}});
 assert.equal(result.data.statuses.length,1);
 assert.equal(result.data.statuses[0].id,'todo-a');
});
