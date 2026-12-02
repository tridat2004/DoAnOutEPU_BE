require('reflect-metadata');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {TalentController}=require('../src/modules/talent/talent.controller');
test('directory response keeps records in data and pagination in sibling meta',async()=>{
 const records=[{id:'user-1',fullName:'Demo user'}];
 const controller=new TalentController({directory:async()=>({items:records,total:17,page:2,totalPages:4,scope:'system'})},{});
 const result=await controller.directory({id:'manager'},{page:2,limit:5,keyword:''});
 assert.deepEqual(result.data,records);
 assert.deepEqual(result.meta,{page:2,limit:5,total:17,totalPages:4});
 assert.equal(result.scope,'system');assert.equal(result.status_code,200);assert.equal(result.error,null);
});
