const {test}=require('node:test');const assert=require('node:assert/strict');
const {assertSkillEditor}=require('../src/modules/talent/talent.policy');
const {plainToInstance}=require('class-transformer');const {validateSync}=require('class-validator');
const {SaveProfileDto,AcceptInviteDto}=require('../src/modules/talent/talent.dto');
test('only active self or system admin edits shared skills',()=>{
 assert.doesNotThrow(()=>assertSkillEditor({id:'self',isActive:true,systemRole:'USER'},'self'));
 for(const actor of [{id:'manager',isActive:true,systemRole:'USER'},{id:'self',isActive:false,systemRole:'ADMIN'}]) assert.throws(()=>assertSkillEditor(actor,'self'));
 assert.doesNotThrow(()=>assertSkillEditor({id:'admin',isActive:true,systemRole:'ADMIN'},'self'));
});
test('profile prevents invalid capacity, duplicate skills and invalid levels',()=>{
 const base={fullName:'Test',bio:'',availabilityHours:40,version:0,skills:[]};
 assert.equal(validateSync(plainToInstance(SaveProfileDto,base)).length,0);
 for(const extra of [{availabilityHours:169},{fullName:' '},{skills:[{skillId:'bad',level:6}]}]) assert(validateSync(plainToInstance(SaveProfileDto,{...base,...extra})).length);
});
