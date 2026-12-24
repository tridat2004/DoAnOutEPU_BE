require('reflect-metadata');
require('dotenv/config');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { DataSource } = require('typeorm');
const { createDatabaseOptions } = require('../src/database/database.config');
const { AddProfilesAndInvitations1796000000000 } = require('../src/database/migrations/1796000000000-AddProfilesAndInvitations');
const { AddTaskSkills1796086400000 } = require('../src/database/migrations/1796086400000-AddTaskSkills');
const { SkillCatalogStatusAndSeed1796200000000 } = require('../src/database/migrations/1796200000000-SkillCatalogStatusAndSeed');
const { AdminSkillsController } = require('../src/modules/talent/skill-catalog.controller');
const { SkillCatalogService } = require('../src/modules/talent/skill-catalog.service');
const { User } = require('../src/modules/users/entities/user.entity');
const { Project } = require('../src/modules/projects/entities/project.entity');
const { Role } = require('../src/modules/auth/entities/role.entity');

test('skill catalog on disposable PostgreSQL', { skip: !process.env.RUN_TALENT_INTEGRATION }, async (t) => {
  const options = createDatabaseOptions();
  const database = 'codex_catalog_test_' + randomUUID().replaceAll('-', '');
  const admin = new Client({ host: options.host, port: options.port, user: options.username, password: options.password, database: options.database });
  await admin.connect();
  let db;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;
    db = new DataSource({ ...options, database, synchronize: true, migrations: [] });
    await db.initialize();
    const runner = db.createQueryRunner();
    for (const Migration of [AddProfilesAndInvitations1796000000000, AddTaskSkills1796086400000, SkillCatalogStatusAndSeed1796200000000]) await new Migration().up(runner);
    await runner.release();

    const save = (type, data) => db.getRepository(type).save(db.getRepository(type).create(data));
    const makeUser = (name) => save(User, { email: `${name}@example.test`, username: name, fullName: name, passwordHash: 'unused', isActive: true, systemRole: 'USER' });
    const [ann, bob] = [await makeUser('ann'), await makeUser('bob')];
    const role = await save(Role, { code: 'member', name: 'Member' });
    const project = await save(Project, { owner: ann, name: 'Catalog', projectKey: 'CAT', status: 'ACTIVE' });
    const service = new SkillCatalogService(db);
    const newSkill = async (name) => (await service.resolveOrCreatePending(ann, [{ name }]))[0].skillId;
    const invite = async (skills, extra = {}) => {
      const [row] = await db.query(
        `INSERT INTO project_invitations(project_id,email,role_id,invited_by,token_hash,proposed_skills,expires_at,delivery_status,revoked_at)
         VALUES ($1,'x@example.test',$2,$3,$4,$5,now()+$6::interval,'sent',$7) RETURNING id`,
        [project.id, role.id, ann.id, randomUUID().replaceAll('-', '').repeat(2), JSON.stringify(skills), extra.expires ?? '7 days', extra.revoked ? new Date() : null],
      );
      return row.id;
    };
    const proposed = async (id) => (await db.query('SELECT proposed_skills AS s FROM project_invitations WHERE id=$1', [id]))[0].s;

    await t.test('the admin list is paged and counts every match', async () => {
      for (const name of ['Paging one', 'Paging two', 'Paging three']) await newSkill(name);
      const controller = new AdminSkillsController(service);
      const pages = [];
      for (const page of [1, 2, 3]) pages.push(await controller.list({ status: 'all', keyword: 'paging', page, limit: 2 }));
      assert.deepEqual(pages.map((p) => p.data.length), [2, 1, 0]);
      assert.equal(new Set(pages.flatMap((p) => p.data.map((s) => s.id))).size, 3);
      assert.deepEqual(pages.map((p) => p.meta), [1, 2, 3].map((page) => ({ page, limit: 2, total: 3, totalPages: 2 })));
      assert.equal((await controller.list({})).meta.limit, 20);
      assert.equal((await controller.list({ status: 'all', keyword: '%' })).meta.total, 0);
    });

    await t.test('a skill proposed in an open invitation cannot be deleted', async () => {
      const id = await newSkill('Invited skill');
      await invite([{ skillId: id, level: 3 }]);
      await assert.rejects(() => service.remove(id), (e) => e.getStatus() === 409);
    });

    await t.test('expired and revoked invitations do not block deletion', async () => {
      const id = await newSkill('Old invite skill');
      await invite([{ skillId: id, level: 3 }], { expires: '-1 day' });
      await invite([{ skillId: id, level: 3 }], { revoked: true });
      assert.deepEqual(await service.remove(id), { id });
    });

    await t.test('merging keeps one entry when an invitation proposes both skills', async () => {
      const [source, target, other] = [await newSkill('Merge source'), await newSkill('Merge target'), await newSkill('Untouched')];
      const both = await invite([{ skillId: source, level: 5 }, { skillId: other, level: 1 }, { skillId: target, level: 2 }]);
      const onlySource = await invite([{ skillId: source, level: 4 }]);
      await service.merge(source, target);
      assert.deepEqual(await proposed(both), [{ skillId: other, level: 1 }, { skillId: target, level: 2 }]);
      assert.deepEqual(await proposed(onlySource), [{ skillId: target, level: 4 }]);
    });

    await t.test('a name another user is adding at the same moment is reused', async () => {
      const rival = db.createQueryRunner();
      await rival.connect();
      await rival.startTransaction();
      const [winner] = await rival.query("INSERT INTO skills(name,category,status,created_by) VALUES('Raced skill','Other','pending',$1) RETURNING id", [bob.id]);
      const pending = service.resolveOrCreatePending(ann, [{ name: 'raced SKILL' }]);
      pending.catch(() => {});
      for (let i = 0; ; i++) {
        const [{ n }] = await db.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
        if (n) break;
        assert.ok(i < 100, 'the second insert never waited');
        await new Promise((r) => setTimeout(r, 20));
      }
      await rival.commitTransaction();
      await rival.release();
      assert.deepEqual(await pending, [{ requested: 'raced SKILL', name: 'Raced skill', skillId: winner.id, created: false }]);
    });

    await t.test('two users adding the same skills in opposite order do not deadlock', async () => {
      for (let round = 0; round < 3; round++) {
        const items = Array.from({ length: 30 }, (_, i) => ({ name: `Round ${round} skill ${String(i).padStart(2, '0')}` }));
        const [a, b] = await Promise.all([service.resolveOrCreatePending(ann, items), service.resolveOrCreatePending(bob, [...items].reverse())]);
        const ids = (rows) => rows.map((r) => r.skillId).sort();
        assert.deepEqual(ids(a), ids(b));
      }
    });
  } finally {
    if (db?.isInitialized) await db.destroy();
    if (created) await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await admin.end();
  }
});
