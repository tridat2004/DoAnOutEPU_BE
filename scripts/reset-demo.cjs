require('reflect-metadata');require('dotenv/config');
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {DataSource}=require('typeorm');
const {createDatabaseOptions}=require('../src/database/database.config');
const {seed}=require('../src/database/seeds/seed');
const {seedScenario}=require('../src/database/seeds/seed-scenario');
(async()=>{
 if(!process.argv.includes('--confirm-local-reset'))throw new Error('This deletes all application data. Pass --confirm-local-reset only after authorizing a full local reset.');
 const options=createDatabaseOptions();
 if(process.env.NODE_ENV==='production'||!['localhost','127.0.0.1','::1'].includes(options.host)||['postgres','template0','template1'].includes(options.database))throw new Error('Refusing to reset a non-local or system database.');
 const db=new DataSource(options);await db.initialize();
 try{
  const [{name}]=await db.query('SELECT current_database() AS name');if(name!==options.database)throw new Error('Database target mismatch.');
  const folder=path.resolve('.local-backups');fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,'before-demo-reset-'+new Date().toISOString().replace(/[:.]/g,'-')+'.dump');
  const dump=process.env.PG_DUMP_PATH||'C:/Program Files/PostgreSQL/16/bin/pg_dump.exe';
  const result=spawnSync(dump,['--host',options.host,'--port',String(options.port),'--username',options.username,'--dbname',options.database,'--format=custom','--file',file],{env:{...process.env,PGPASSWORD:options.password},encoding:'utf8',windowsHide:true});
  if(result.status!==0)throw new Error('Backup failed; database untouched. '+(result.stderr||result.error?.message||''));
  const check=spawnSync(path.join(path.dirname(dump),'pg_restore.exe'),['--list',file],{encoding:'utf8',windowsHide:true});
  if(check.status!==0||!check.stdout.includes('TABLE DATA'))throw new Error('Backup validation failed; database untouched.');
  console.log('Verified local database backup: '+file);
  await db.transaction(async tx=>{await tx.query('DROP SCHEMA public CASCADE');await tx.query('CREATE SCHEMA public');});
  await db.runMigrations();
  process.env.SEED_PROJECT_KEY='SHOP';process.env.SEED_PROJECT_NAME='Commerce Platform';
  await seed(db);console.log(JSON.stringify(await seedScenario(db)));
  console.log('Local reset and demo seed complete. Default password: '+(process.env.SEED_DEFAULT_PASSWORD?'configured by SEED_DEFAULT_PASSWORD':'Seed123!'));
  console.log(JSON.stringify(await db.query("SELECT email,username FROM users WHERE username IN ('system.admin','project.admin','manager','viewer') ORDER BY username")));
 }finally{await db.destroy();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
