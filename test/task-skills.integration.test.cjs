require('reflect-metadata');require('dotenv/config');
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {Client}=require('pg'),{DataSource}=require('typeorm'),{of,throwError}=require('rxjs');
const {createDatabaseOptions}=require('../src/database/database.config');
const {AddProfilesAndInvitations1796000000000:ProfileMigration}=require('../src/database/migrations/1796000000000-AddProfilesAndInvitations');
const {AddTaskSkills1796086400000:SkillMigration}=require('../src/database/migrations/1796086400000-AddTaskSkills');
const {SkillCatalogStatusAndSeed1796200000000:StatusMigration}=require('../src/database/migrations/1796200000000-SkillCatalogStatusAndSeed');
const {AddLabelsChecklistsPreferences1796400000000:ExtrasMigration}=require('../src/database/migrations/1796400000000-AddLabelsChecklistsPreferences');
const {TalentService}=require('../src/modules/talent/talent.service');
const {TaskSkillsService}=require('../src/modules/ai-assignment/task-skills.service');
const {RecommendationService}=require('../src/modules/ai-assignment/recommendation.service');
const entity=(path,name)=>require('../src/modules/'+path)[name];
const User=entity('users/entities/user.entity','User'),Project=entity('projects/entities/project.entity','Project');
const Role=entity('auth/entities/role.entity','Role'),Member=entity('projects/entities/project-member.entity','ProjectMember');
const Permission=entity('auth/entities/permission.entity','Permission'),RolePermission=entity('auth/entities/role-permission.entity','RolePermission');
const Task=entity('tasks/entities/task.entity','Task'),TaskType=entity('tasks/entities/task-type.entity','TaskType');
const Status=entity('tasks/entities/task-status.entity','TaskStatus'),Priority=entity('tasks/entities/priority.entity','Priority');

test('catalog task skill lifecycle, cache, permissions, SQL ranking and assignment', {skip:!process.env.RUN_TASK_SKILLS_INTEGRATION},async()=>{
 const options=createDatabaseOptions(),database='codex_skills_test_'+randomUUID().replaceAll('-','');
 assert.match(database,/^codex_skills_test_[a-f0-9]{32}$/);
 const admin=new Client({host:options.host,port:options.port,user:options.username,password:options.password,database:options.database});
 await admin.connect();let db,created=false;
 try{
  await admin.query(`CREATE DATABASE "${database}"`);created=true;
  db=new DataSource({...options,database,synchronize:true,migrations:[]});await db.initialize();
  const runner=db.createQueryRunner();await runner.connect();
  await new ProfileMigration().up(runner);await new SkillMigration().up(runner);await new StatusMigration().up(runner);
  await db.query('DROP TABLE notification_preferences');await new ExtrasMigration().up(runner); // the migration creates that table itself
  const save=(type,data)=>db.getRepository(type).save(db.getRepository(type).create(data));
  const makeUser=(name,isActive=true,systemRole='USER')=>save(User,{email:name+'@example.test',username:name,fullName:name,passwordHash:'unused',isActive,systemRole});
  const owner=await makeUser('owner',true,'ADMIN'),a=await makeUser('unrelated'),b=await makeUser('qualified'),c=await makeUser('partial');
  const inactive=await makeUser('inactive'),viewer=await makeUser('viewer'),outsider=await makeUser('outsider');
  const role=await save(Role,{name:'Member',code:'member'}),viewRole=await save(Role,{name:'Viewer',code:'viewer'});
  for(const code of ['task.view','task.update','task.assign']){
   const permission=await save(Permission,{code,name:code});await save(RolePermission,{role,permission});
   if(code==='task.view')await save(RolePermission,{role:viewRole,permission});
  }
  const project=await save(Project,{name:'Test',projectKey:'TEST',owner,status:'ACTIVE'});
  for(const user of [a,b,c,inactive,viewer])await save(Member,{project,user,role:user===viewer?viewRole:role,joinedAt:new Date()});
  const taskType=await save(TaskType,{code:'task',name:'Task'}),status=await save(Status,{code:'todo',name:'Todo',position:0}),done=await save(Status,{code:'done',name:'Done',position:1,isDone:true}),priority=await save(Priority,{code:'medium',name:'Medium',weight:1});
  let number=0;
  const makeTask=(extra={})=>save(Task,{project,taskType,status,priority,reporter:owner,title:'Build login',description:'Password login',taskCode:'TEST-'+(++number),...extra});
  const task=await makeTask();
  const talent=new TalentService(db),catalog=await talent.catalog(),auth=catalog.find(s=>s.name==='Authentication'),java=catalog.find(s=>s.name==='Java');
  for(const [user,skill,level] of [[a,java,5],[b,auth,4],[c,auth,2],[inactive,auth,5],[viewer,auth,5]]){
   await talent.save(user.id,{fullName:user.fullName,bio:'',availabilityHours:40,version:0,skills:[{skillId:skill.id,level}]},{...user,isActive:true});
  }
  await db.getRepository(User).update(inactive.id,{isActive:false});
  let calls=0;
  const http={post:(url,body)=>{
   calls++;assert(url.endsWith('/task-skills/extract'));assert.deepEqual(Object.keys(body).sort(),['catalog','description','title']);
   assert(!JSON.stringify(body).includes('example.test'));assert(!JSON.stringify(body).includes('Unreviewed thing'));
   return of({data:{skills:[{skillId:auth.id,level:4}]}});
  }};
  process.env.AI_AGENT_BASE_URL='http://agent.test';
  const service=new TaskSkillsService(db,http,talent);
  let aiAnswer=null;const aiRequests=[];
  const aiHttp={post:(url,body)=>{assert(url.endsWith('/recommend-assignee'));aiRequests.push(body);return aiAnswer?of({data:aiAnswer}):throwError(()=>new Error('AI down'));}};
  const reco=new RecommendationService(db,service,{pushSavedNotification:async()=>{}},new (require('../src/modules/capacity/capacity.service').CapacityService)(db),aiHttp);
  await assert.rejects(()=>service.get(project.id,task.id,outsider.id),e=>e.getStatus()===403);
  const initial=await service.get(project.id,task.id,owner.id);
  assert.equal(initial.confirmed,false);
  await assert.rejects(()=>service.suggest(project.id,task.id,viewer.id,{contentVersion:initial.contentVersion}),e=>e.getStatus()===403);
  await assert.rejects(()=>reco.recommendAssignee(project.id,task.id,owner),e=>e.getStatus()===400);
  const suggestions=await service.suggest(project.id,task.id,owner.id,{contentVersion:initial.contentVersion});
  assert.equal(calls,1);assert.equal((await service.get(project.id,task.id,owner.id)).skills.length,0);
  assert.equal((await service.suggest(project.id,task.id,owner.id,{contentVersion:initial.contentVersion})).cached,true);assert.equal(calls,1);
  await service.suggest(project.id,task.id,owner.id,{contentVersion:initial.contentVersion,force:true});assert.equal(calls,2);
  // An unreviewed skill neither reaches the AI nor invalidates cached suggestions.
  await db.query("INSERT INTO skills(name,category,status) VALUES('Unreviewed thing','Other','pending')");
  assert.equal((await service.suggest(project.id,task.id,owner.id,{contentVersion:initial.contentVersion})).cached,true);assert.equal(calls,2);
  await service.suggest(project.id,task.id,owner.id,{contentVersion:initial.contentVersion,force:true});assert.equal(calls,3);
  const saved=await service.save(project.id,task.id,owner.id,{...initial,skills:suggestions.skills});
  assert.equal(saved.revision,1);assert.equal(saved.confirmed,true);
  await assert.rejects(()=>service.save(project.id,task.id,owner.id,{...initial,skills:suggestions.skills}),e=>e.getStatus()===409);
  await makeTask({assignee:c,dueDate:'2020-01-01'});await makeTask({assignee:c,dueDate:'2020-01-01'});
  await makeTask({assignee:b,dueDate:'2020-01-01',status:done});
  const deleted=await makeTask({assignee:b,dueDate:'2020-01-01'});await db.getRepository(Task).softDelete(deleted.id);
  const ranked=(await reco.recommendAssignee(project.id,task.id,owner)).data;
  assert.equal(ranked.algorithmVersion,'catalog-v2');assert.equal(ranked.recommendedUser.id,b.id);
  assert.deepEqual(ranked.topCandidates.map(r=>r.userId),[b.id,c.id,a.id]);
  assert.equal(ranked.topCandidates[0].finalScore,1);assert.equal(ranked.topCandidates[0].openTasksCount,0);
  assert.equal(ranked.topCandidates[1].overdueTasksCount,2);assert.equal(ranked.topCandidates[2].finalScore,0);
  assert(ranked.topCandidates[2].missingEvidence.includes('matchingSkills'));
  // Only people with a matching skill reach the AI, by handle, and finished work from this project comes along.
  assert.equal(aiRequests.length,1);assert.deepEqual(aiRequests[0].candidates.map(x=>[x.id,x.skillFit,x.recentTasks.length]),[['M1',1,1],['M2',.5,0]]);
  assert(!/qualified|partial|example\.test/.test(JSON.stringify(aiRequests[0])));assert(!JSON.stringify(aiRequests[0]).includes(b.id));
  const assignment={recommendationId:ranked.recommendationId,userId:b.id,expectedTaskUpdatedAt:ranked.taskUpdatedAt};
  const staleEntity=await db.getRepository(Task).findOneByOrFail({id:task.id});
  await service.save(project.id,task.id,owner.id,{...saved,skills:[{skillId:auth.id,level:3}]});
  await assert.rejects(()=>reco.assign(project.id,task.id,assignment,owner),e=>e.getStatus()===409);
  staleEntity.position=99;await db.getRepository(Task).save(staleEntity);
  await assert.rejects(()=>reco.assign(project.id,task.id,assignment,owner),e=>e.getStatus()===409);
  aiAnswer={picks:[{id:'M2',score:81,reason:'Knows the login flow.',risk:'Two overdue tasks.'},{id:'M1',score:77,reason:'Strong skills.',risk:''}]};
  const fresh=(await reco.recommendAssignee(project.id,task.id,owner)).data;
  assert.equal(fresh.algorithmVersion,'ai-v1');assert.deepEqual(fresh.topCandidates.map(r=>[r.userId,r.finalScore,r.risk]),[[c.id,.81,'Two overdue tasks.'],[b.id,.77,'']]);
  const payload={...assignment,recommendationId:fresh.recommendationId,expectedTaskUpdatedAt:fresh.taskUpdatedAt};
  const applied=(await reco.assign(project.id,task.id,payload,owner)).data;assert.equal(applied.assigneeUserId,b.id);
  assert.equal((await reco.assign(project.id,task.id,payload,owner)).data.alreadyApplied,true);
  await db.query("UPDATE tasks SET title='Different task',updated_at=now() WHERE id=$1",[task.id]);
  const stale=await service.get(project.id,task.id,owner.id);assert.equal(stale.stale,true);
  await assert.rejects(()=>reco.recommendAssignee(project.id,task.id,owner),e=>e.getStatus()===400);
  await assert.rejects(()=>service.save(project.id,task.id,owner.id,{...saved,skills:[]}),e=>e.getStatus()===409);
  await service.save(project.id,task.id,owner.id,{...stale,skills:[]});
  await assert.rejects(()=>reco.recommendAssignee(project.id,task.id,owner),e=>e.getStatus()===400);
  const {CapacityService}=require('../src/modules/capacity/capacity.service');
  const {AddTaskCapacity1796090000000:CapacityMigration}=require('../src/database/migrations/1796090000000-AddTaskCapacity');
  await new CapacityMigration().up(runner);
  const capacity=new CapacityService(db);
  await assert.rejects(()=>capacity.memberSuggestions(project.id,viewer.id),e=>e.getStatus()===403);
  await assert.rejects(()=>capacity.summary(project.id,outsider.id),e=>e.getStatus()===403);
  await talent.save(outsider.id,{fullName:outsider.fullName,bio:'',availabilityHours:40,version:0,skills:[{skillId:auth.id,level:4}]},outsider);
  const schedule={startDate:'2030-01-07',dueDate:'2030-01-11',remainingHours:30,estimatedHours:30};
  await db.getRepository(Task).update(task.id,schedule);
  const state=await service.get(project.id,task.id,owner.id);await service.save(project.id,task.id,owner.id,{...state,skills:[{skillId:auth.id,level:3}]});
  const otherProject=await save(Project,{name:'Private other project',projectKey:'OTHER',owner,status:'ACTIVE'});
  const busyTask=await makeTask({...schedule,project:otherProject,assignee:outsider,remainingHours:50});
  await db.getRepository(Project).update(project.id,{startDate:schedule.startDate,endDate:schedule.dueDate});
  const members=await capacity.memberSuggestions(project.id,owner.id);
  assert.deepEqual(members.candidates.map(c=>c.id),[outsider.id]);
  assert.equal(members.candidates[0].capacity.overbookedDays,5);
  assert(!JSON.stringify(members).includes('Private other project'));
  const all=(await capacity.forecasts([outsider.id],schedule.startDate,schedule.dueDate)).get(outsider.id);
  assert.equal(all.allocatedHours,50);assert.equal(all.overloadHours,10);
  await assert.rejects(()=>db.transaction(tx=>capacity.check(outsider.id,schedule,task.id,false,tx)),e=>e.getStatus()===409 && e.getResponse().error==='CAPACITY_OVERLOAD');
  assert.equal((await db.transaction(tx=>capacity.check(outsider.id,schedule,task.id,true,tx))).overloadHours,40);
  await db.getRepository(Project).update(otherProject.id,{archivedAt:new Date()});
  assert.equal((await capacity.forecasts([outsider.id],schedule.startDate,schedule.dueDate)).get(outsider.id).allocatedHours,0);
  await db.getRepository(Project).update(otherProject.id,{archivedAt:null});
  await db.getRepository(Task).update(busyTask.id,{status:done});
  assert.equal((await capacity.forecasts([outsider.id],schedule.startDate,schedule.dueDate)).get(outsider.id).allocatedHours,0);
  const summary=await capacity.summary(project.id,owner.id);assert(summary.unassigned>=0);assert(summary.missingSchedule>0);
  await assert.rejects(()=>capacity.preview(project.id,task.id,owner.id,{assigneeUserId:outsider.id}),e=>e.getStatus()===400);
  await assert.rejects(()=>db.query('UPDATE tasks SET start_date=$1,due_date=$2 WHERE id=$3',['2030-02-01','2030-01-01',task.id]),e=>e.code==='23514');
  const staleTx=db.createQueryRunner();await staleTx.connect();await staleTx.startTransaction('SERIALIZABLE');
  try {
    await staleTx.query('SELECT id FROM users WHERE id=$1',[outsider.id]);
    await db.transaction(async tx=>{
      await capacity.check(outsider.id,{...schedule,remainingHours:35},undefined,false,tx);
      await tx.getRepository(Task).save(tx.getRepository(Task).create({project:otherProject,taskType,status,priority,reporter:owner,assignee:outsider,title:'Concurrent allocation',taskCode:'TEST-CONCURRENT',...schedule,remainingHours:35}));
    });
    await assert.rejects(()=>capacity.check(outsider.id,{...schedule,remainingHours:20},task.id,false,staleTx.manager),e=>e.code==='40001');
  } finally {await staleTx.rollbackTransaction();await staleTx.release();}
  await new CapacityMigration().down(runner);
  await new StatusMigration().down(runner);
  await new SkillMigration().down(runner);await runner.release();
  console.log('Verified ID matching, confirmation, content/revision conflicts, cached AI, eligibility, workload exclusions, overdue, stale and idempotent assignment.');
 }finally{
  if(db?.isInitialized)await db.destroy();
  if(created)await admin.query(`DROP DATABASE "${database}"`);
  await admin.end();
 }
});


