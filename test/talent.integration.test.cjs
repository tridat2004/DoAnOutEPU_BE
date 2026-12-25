require('reflect-metadata');require('dotenv/config');
const {test}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const {Client}=require('pg');const {DataSource}=require('typeorm');
const {createDatabaseOptions}=require('../src/database/database.config');
const {AddProfilesAndInvitations1796000000000:Migration}=require('../src/database/migrations/1796000000000-AddProfilesAndInvitations');
const {SkillCatalogStatusAndSeed1796200000000:StatusMigration}=require('../src/database/migrations/1796200000000-SkillCatalogStatusAndSeed');
const {TalentService}=require('../src/modules/talent/talent.service');const {InvitationsService,tokenHash}=require('../src/modules/talent/invitations.service');
const get=(path,key)=>require('../src/modules/'+path)[key];
const User=get('users/entities/user.entity','User'),Project=get('projects/entities/project.entity','Project'),Role=get('auth/entities/role.entity','Role'),Member=get('projects/entities/project-member.entity','ProjectMember');
test('profile and invitation lifecycle on disposable PostgreSQL', {skip:!process.env.RUN_TALENT_INTEGRATION},async()=>{
 const options=createDatabaseOptions();const database='codex_talent_test_'+randomUUID().replaceAll('-','');assert.match(database,/^codex_talent_test_[a-f0-9]{32}$/);
 const admin=new Client({host:options.host,port:options.port,user:options.username,password:options.password,database:options.database});await admin.connect();let db,created=false;
 try {
  await admin.query(`CREATE DATABASE "${database}"`);created=true;db=new DataSource({...options,database,synchronize:true,migrations:[]});await db.initialize();
  const q=db.createQueryRunner();await q.connect();const migration=new Migration();await migration.up(q);await new StatusMigration().up(q);
  const save=(kind,data)=>db.getRepository(kind).save(db.getRepository(kind).create(data));
  const owner=await save(User,{email:'owner@example.test',username:'owner',fullName:'Owner',passwordHash:'unused',isActive:true,systemRole:'ADMIN'});
  const other=await save(User,{email:'other@example.test',username:'other',fullName:'Other',passwordHash:'unused',isActive:true,systemRole:'USER'});
  const role=await save(Role,{code:'member',name:'Member'});const project=await save(Project,{owner,name:'Invitation test',projectKey:'INV',status:'ACTIVE'});
  const talent=new TalentService(db);let sent=[];let fail=false;
  const mail={assertConfigured(){},async send(email,name,token){if(fail)throw Error('SMTP failed');sent.push({email,name,token})}};
  const invites=new InvitationsService(db,talent,mail,{notifyProjectMemberAdded:async()=>{},notifyInvitationAccepted:async()=>{}});
  const catalog=await talent.catalog();const react=catalog.find(s=>s.name==='React');assert(react);
  assert.equal((await talent.createSkill({name:'React.js',category:'Frontend'})).id,react.id);
  const initial=await talent.profile(other.id);assert.equal(initial.version,0);
  const dto={fullName:'Updated name',bio:'Build React apps',availabilityHours:25,version:0,skills:[{skillId:react.id,level:4}]};
  await assert.rejects(()=>talent.save(other.id,dto,{...other,id:'random'}),e=>e.getStatus()===403);
  const saved=await talent.save(other.id,dto,other);assert.equal(saved.skills[0].levelScore,80);assert.equal(saved.version,1);
  await assert.rejects(()=>talent.save(other.id,dto,other),e=>e.getStatus()===409);
  await assert.rejects(()=>talent.legacyWrite(owner.id,other,'create',{skillName:'Python',levelScore:80}),e=>e.getStatus()===403);
  const candidates=await talent.candidates(project.id,'other',owner);assert.equal(candidates[0].skills[0].skillName,'React');
  assert.deepEqual(await invites.list(project.id,owner),[]);
  const input={email:'new@example.test',roleId:role.id,skills:[{skillId:react.id,level:4}]};
  const createdInvite=await invites.create(project.id,input,owner);const token=sent[0].token;
  const pending=await invites.list(project.id,owner);assert.equal(pending.length,1);assert.equal(pending[0].id,createdInvite.id);assert.equal(pending[0].role,role.name);
  const [stored]=await db.query('SELECT token_hash,delivery_status FROM project_invitations WHERE id=$1',[createdInvite.id]);assert.equal(stored.token_hash,tokenHash(token));assert.equal(stored.delivery_status,'sent');assert(!JSON.stringify(stored).includes(token));
  assert.equal((await invites.preview(token)).skills[0].name,'React');
  const accepted=await invites.acceptNew({token,fullName:'New user',username:'newuser',password:'StrongSecret123!',skills:[{skillId:react.id,level:2}]});assert.equal(accepted.projectId,project.id);
  assert.deepEqual(await invites.list(project.id,owner),[]);
  const account=await db.getRepository(User).findOneBy({email:input.email});assert.equal(account.systemRole,'USER');assert.equal((await talent.profile(account.id)).skills[0].level,2);
  assert.equal(await db.getRepository(Member).count({where:{user:{id:account.id}}}),1);
  await assert.rejects(()=>invites.preview(token),e=>e.getStatus()===404);
  await assert.rejects(()=>invites.acceptNew({token,fullName:'Duplicate',username:'duplicate',password:'StrongSecret123!',skills:[]}),e=>e.getStatus()===404);
  const revoked=await invites.create(project.id,{...input,email:'revoked@example.test'},owner);await invites.revoke(project.id,revoked.id,owner);await assert.rejects(()=>invites.preview(sent.at(-1).token),e=>e.getStatus()===404);
  const expired=await invites.create(project.id,{...input,email:'expired@example.test'},owner);await db.query("UPDATE project_invitations SET expires_at=now()-interval '1 day' WHERE id=$1",[expired.id]);await assert.rejects(()=>invites.preview(sent.at(-1).token),e=>e.getStatus()===404);
  fail=true;await assert.rejects(()=>invites.create(project.id,{...input,email:'fail@example.test'},owner));const [failed]=await db.query("SELECT delivery_status,revoked_at FROM project_invitations WHERE email='fail@example.test'");assert.equal(failed.delivery_status,'failed');assert(failed.revoked_at);fail=false;
  await invites.create(project.id,{...input,email:'race@example.test'},owner);const raceToken=sent.at(-1).token;
  const raceUser=await save(User,{email:'race@example.test',username:'race',fullName:'Existing after invite',passwordHash:'unused',isActive:true,systemRole:'USER'});
  await assert.rejects(()=>invites.acceptExisting(raceToken,other),e=>e.getStatus()===403);
  await invites.acceptExisting(raceToken,raceUser);assert.equal((await talent.profile(raceUser.id)).skills.length,0);
  await invites.create(project.id,{...input,email:'concurrent@example.test'},owner);const ct=sent.at(-1).token;
  const results=await Promise.allSettled([1,2].map(i=>invites.acceptNew({token:ct,fullName:'Concurrent',username:'parallel'+i,password:'StrongSecret123!',skills:[]})));assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await new StatusMigration().down(q);await migration.down(q);await q.release();console.log('Verified migration, aliases, profile version/ownership, readonly preview, SMTP failure, hashed tokens, expiry, revocation, confirmation, wrong account and concurrent single-use acceptance');
 } finally {if(db?.isInitialized)await db.destroy();if(created)await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);await admin.end()}
});


