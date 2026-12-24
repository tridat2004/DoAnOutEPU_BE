require('reflect-metadata');require('dotenv/config');
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {Client}=require('pg'),{DataSource}=require('typeorm');
const {createDatabaseOptions}=require('../src/database/database.config');
const {seed}=require('../src/database/seeds/seed');
const {seedScenario}=require('../src/database/seeds/seed-scenario');
const {CapacityService}=require('../src/modules/capacity/capacity.service');
test('fresh migrations and coherent demo seed with capacity scenarios',{skip:!process.env.RUN_SEED_INTEGRATION},async()=>{
 const options=createDatabaseOptions(),database='codex_seed_test_'+randomUUID().replaceAll('-','');
 const admin=new Client({host:options.host,port:options.port,user:options.username,password:options.password,database:options.database});await admin.connect();let db;
 try{
  await admin.query(`CREATE DATABASE "${database}"`);
  db=new DataSource({...options,database});await db.initialize();await db.runMigrations();
  process.env.SEED_PROJECT_KEY='SHOP';process.env.SEED_PROJECT_NAME='Commerce Platform';await seed(db);const report=await seedScenario(db);
  assert.equal(report.tasks,40);
  const [counts]=await db.query('SELECT (SELECT count(*) FROM projects)::int AS projects,(SELECT count(*) FROM tasks)::int AS tasks,(SELECT count(*) FROM task_skill_state)::int AS confirmed');
  assert.deepEqual(counts,{projects:4,tasks:40,confirmed:40});
  const priorities=await db.query('SELECT p.project_key,count(DISTINCT t.priority_id)::int AS kinds FROM tasks t JOIN projects p ON p.id=t.project_id GROUP BY 1');assert(priorities.every(p=>p.kinds===4),JSON.stringify(priorities));
  const invalid=await db.query(`SELECT t.id FROM tasks t WHERE t.board_column_id IS NULL OR t.start_date>t.due_date OR t.remaining_hours IS NULL OR (t.assignee_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=t.project_id AND m.user_id=t.assignee_user_id))`);assert.equal(invalid.length,0);
  const [manager]=await db.query("SELECT id FROM users WHERE username='manager'");const [portal]=await db.query("SELECT id FROM projects WHERE project_key='PORTAL'");
  const capacity=new CapacityService(db),suggestions=await capacity.memberSuggestions(portal.id,manager.id);
  assert(suggestions.candidates.some(c=>c.username==='demo.binh'));
  const people=await db.query("SELECT id,username FROM users WHERE username IN ('demo.an','demo.binh')");
  const loads=await capacity.forecasts(people.map(p=>p.id),report.workWeek.start,report.workWeek.end);
  assert.equal(loads.get(people.find(p=>p.username==='demo.an').id).overloadHours,30);
  assert.equal(loads.get(people.find(p=>p.username==='demo.binh').id).overloadHours,0);
  const {TalentService}=require('../src/modules/talent/talent.service');const directory=new TalentService(db);
  const managerView=await directory.directory(manager.id,'',1,5);assert.equal(managerView.total,17);assert.equal(managerView.items.length,5);assert.equal(managerView.totalPages,4);assert.equal(managerView.scope,'system');
  const an=people.find(p=>p.username==='demo.an');const employeeView=await directory.directory(an.id,'',1,50);
  assert.equal(employeeView.scope,'shared-projects');assert(employeeView.items.some(u=>u.id===an.id));assert(!employeeView.items.some(u=>u.username==='demo.minh'));
  const backend=await directory.directory(manager.id,'NestJS',1,20);assert.equal(backend.total,2);assert(backend.items.every(u=>u.availabilityHours===40));
  assert.equal((await directory.directory(manager.id,'%',1,20)).total,0);
  assert(!JSON.stringify(managerView).includes('password'));assert(!JSON.stringify(managerView).includes('token'));
  await assert.rejects(()=>directory.directory(randomUUID()),e=>e.getStatus()===403);
  await assert.rejects(()=>seedScenario(db),/already exists/);assert.equal((await db.query('SELECT count(*)::int AS n FROM tasks'))[0].n,40);
  console.log('Validated fresh migrations, 4 projects, 40 confirmed tasks, memberships, repeat-run protection and busy/free staff ranking.');
 }finally{if(db?.isInitialized)await db.destroy();await admin.query(`DROP DATABASE IF EXISTS "${database}"`);await admin.end();}
});
