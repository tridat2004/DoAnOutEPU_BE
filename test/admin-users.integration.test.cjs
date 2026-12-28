require('reflect-metadata');
require('dotenv/config');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { DataSource } = require('typeorm');
const { createDatabaseOptions } = require('../src/database/database.config');
const { User } = require('../src/modules/users/entities/user.entity');
const { ProjectMember } = require('../src/modules/projects/entities/project-member.entity');
const bcrypt = require('bcryptjs');
const { JwtService } = require('@nestjs/jwt');
const { UsersService } = require('../src/modules/users/users.service');
const { UsersController } = require('../src/modules/users/users.controller');
const { AuthService } = require('../src/modules/auth/auth.services');
const { AdminUsersController } = require('../src/modules/auth/admin-users.controller');

test('admin user management on disposable PostgreSQL', { skip: !process.env.RUN_TALENT_INTEGRATION }, async (t) => {
  const options = createDatabaseOptions();
  const database = 'codex_users_test_' + randomUUID().replaceAll('-', '');
  const admin = new Client({ host: options.host, port: options.port, user: options.username, password: options.password, database: options.database });
  await admin.connect();
  let db;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;
    db = new DataSource({ ...options, database, synchronize: true, migrations: [] });
    await db.initialize();
    const users = new UsersService(db.getRepository(User), db.getRepository(ProjectMember));
    const cache = new Map();
    const redis = {
      get: async (key) => cache.get(key) ?? null,
      set: async (key, value) => void cache.set(key, value),
      del: async (key) => void cache.delete(key),
      take: async (key) => { const value = cache.get(key) ?? null; cache.delete(key); return value; },
      deleteByPattern: async (pattern) => { for (const key of cache.keys()) if (key.startsWith(pattern.replace('*', ''))) cache.delete(key); },
      incrementWithExpiry: async (key) => { cache.set(key, String(Number(cache.get(key) ?? 0) + 1)); return Number(cache.get(key)); },
    };
    const auth = new AuthService(users, new JwtService({}), redis, db.getRepository(ProjectMember), {}, { disconnectUser() {} });
    const controller = new AdminUsersController(auth, users);
    const make = (name, isActive, systemRole) => db.getRepository(User).save({ email: `${name}@example.test`, username: name, fullName: name, passwordHash: 'unused', isActive, systemRole });
    await make('ann', true, 'ADMIN');
    const bob = await make('bob', false, 'USER');
    await make('cat', true, 'USER');

    await t.test('the admin list shows status and role, and can include suspended accounts', async () => {
      const all = await controller.findAll({ onlyActive: false });
      assert.deepEqual(all.data.map((u) => [u.fullName, u.isActive, u.systemRole]), [['ann', true, 'ADMIN'], ['bob', false, 'USER'], ['cat', true, 'USER']]);
      assert.ok(all.data[0].createdAt);
      assert.deepEqual((await controller.findAll({ onlyActive: true })).data.map((u) => u.fullName), ['ann', 'cat']);
    });

    await t.test('the admin list is paged', async () => {
      const second = await controller.findAll({ onlyActive: false, limit: 2, page: 2 });
      assert.deepEqual(second.data.map((u) => u.fullName), ['cat']);
      assert.deepEqual(second.meta, { page: 2, limit: 2, total: 3, totalPages: 2 });
    });

    await t.test('regular users still cannot see suspended accounts, status or role', async () => {
      const result = await new UsersController(users).findAll({ onlyActive: false }, { systemRole: 'USER' });
      assert.deepEqual(result.data.map((u) => Object.keys(u).sort()), Array(2).fill(['avatarUrl', 'email', 'fullName', 'id', 'username']));
    });

    await t.test('a password reset also lifts the lock from too many failed logins', async () => {
      await controller.updateStatus(bob.id, { isActive: true }, { id: 'someone-else' });
      const attempt = () => auth.login({ email: bob.email, password: 'wrong' }, {});
      for (let i = 0; i < 20; i++) await attempt().catch(() => {});
      await assert.rejects(attempt, (e) => e.getStatus() === 429);
      await controller.resetPassword(bob.id, { password: 'Fresh123!' });
      await assert.rejects(attempt, (e) => e.getStatus() === 401);
    });

    await t.test('changing your own password keeps this session and ends the others', async () => {
      const dan = await make('dan', true, 'USER');
      await users.updatePasswordHash(dan.id, await bcrypt.hash('Old12345!', 4));
      const browser = () => { const cookies = {}; return { cookies, cookie: (name, value) => { cookies[name] = value; }, clearCookie() {} }; };
      const [here, elsewhere] = [browser(), browser()];
      await auth.login({ email: dan.email, password: 'Old12345!' }, here);
      await auth.login({ email: dan.email, password: 'Old12345!' }, elsewhere);

      await assert.rejects(() => auth.changePassword(dan.id, { currentPassword: 'nope', newPassword: 'New12345!' }, here),
        (e) => e.getStatus() === 400 && e.getResponse().error === 'CURRENT_PASSWORD_INCORRECT');
      await assert.rejects(() => auth.changePassword(dan.id, { currentPassword: 'Old12345!', newPassword: 'Old12345!' }, here),
        (e) => e.getResponse().error === 'PASSWORD_UNCHANGED');
      assert.equal((await auth.validateAccessToken(elsewhere.cookies.access_token)).id, dan.id);

      await auth.changePassword(dan.id, { currentPassword: 'Old12345!', newPassword: 'New12345!' }, here);
      assert.equal((await auth.validateAccessToken(here.cookies.access_token)).id, dan.id);
      await assert.rejects(() => auth.validateAccessToken(elsewhere.cookies.access_token), (e) => e.getStatus() === 401);
      await assert.rejects(() => auth.login({ email: dan.email, password: 'Old12345!' }, browser()), (e) => e.getStatus() === 401);
      await auth.login({ email: dan.email, password: 'New12345!' }, browser());
    });

    await t.test('guessing the current password is limited', async () => {
      const eve = await make('eve', true, 'USER');
      await users.updatePasswordHash(eve.id, await bcrypt.hash('Real1234!', 4));
      const change = (currentPassword) => auth.changePassword(eve.id, { currentPassword, newPassword: 'New12345!' }, { cookie() {} });
      for (let i = 0; i < 5; i++) await change('guess').catch(() => {});
      await assert.rejects(() => change('Real1234!'), (e) => e.getStatus() === 429);
    });
  } finally {
    if (db?.isInitialized) await db.destroy();
    if (created) await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await admin.end();
  }
});
