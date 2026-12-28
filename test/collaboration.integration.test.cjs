require('reflect-metadata');
require('dotenv/config');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { DataSource } = require('typeorm');
const { JwtService } = require('@nestjs/jwt');
const nodemailer = require('nodemailer');
const { createDatabaseOptions } = require('../src/database/database.config');
const get = (path, key) => require('../src/modules/' + path)[key];
const User = get('users/entities/user.entity', 'User');
const Project = get('projects/entities/project.entity', 'Project');
const ProjectMember = get('projects/entities/project-member.entity', 'ProjectMember');
const Role = get('auth/entities/role.entity', 'Role');
const Task = get('tasks/entities/task.entity', 'Task');
const TaskComment = get('tasks/entities/task-comment.entity', 'TaskComment');
const Notification = get('notifications/entities/notification.entity', 'Notification');
const { NotificationsService } = require('../src/modules/notifications/notifications.service');
const { TaskCommentsService } = require('../src/modules/tasks/task-comments.service');
const { DueRemindersService } = require('../src/modules/reminders/due-reminders.service');
const { UsersService } = require('../src/modules/users/users.service');
const { AuthService } = require('../src/modules/auth/auth.services');
const { PasswordResetService } = require('../src/modules/auth/password-reset.service');

function fakeRedis() {
  const cache = new Map();
  return {
    cache,
    get: async (key) => cache.get(key) ?? null,
    set: async (key, value) => void cache.set(key, value),
    del: async (key) => void cache.delete(key),
    take: async (key) => { const value = cache.get(key) ?? null; cache.delete(key); return value; },
    setIfAbsent: async (key, value) => !cache.has(key) && !!cache.set(key, value),
    deleteByPattern: async (pattern) => { for (const key of [...cache.keys()]) if (key.startsWith(pattern.replace('*', ''))) cache.delete(key); },
    incrementWithExpiry: async (key) => { cache.set(key, String(Number(cache.get(key) ?? 0) + 1)); return Number(cache.get(key)); },
  };
}

test('mentions, due reminders and password reset on disposable PostgreSQL', { skip: !process.env.RUN_TALENT_INTEGRATION }, async (t) => {
  const options = createDatabaseOptions();
  const database = 'codex_collab_test_' + randomUUID().replaceAll('-', '');
  const admin = new Client({ host: options.host, port: options.port, user: options.username, password: options.password, database: options.database });
  await admin.connect();
  let db;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;
    db = new DataSource({ ...options, database, synchronize: true, migrations: [] });
    await db.initialize();
    const repo = (entity) => db.getRepository(entity);
    const user = (name, isActive = true) => repo(User).save({ email: `${name}@example.test`, username: name, fullName: name, passwordHash: 'unused', isActive });
    const [ann, bob, cat, outsider, gone] = [await user('ann'), await user('bob'), await user('cat'), await user('outsider'), await user('gone', false)];
    const role = await repo(Role).save({ code: 'member', name: 'Member' });
    const project = await repo(Project).save({ name: 'P', projectKey: 'PPP', owner: ann });
    for (const member of [ann, bob, cat, gone]) await repo(ProjectMember).save({ project, user: member, role });
    const priority = await repo('priorities').save({ code: 'medium', name: 'Medium', weight: 2 });
    const taskType = await repo('task_types').save({ code: 'task', name: 'Task' });
    const todo = await repo('task_statuses').save({ code: 'todo', name: 'To Do', position: 0, color: '#000000' });
    const done = await repo('task_statuses').save({ code: 'done', name: 'Done', isDone: true, position: 1, color: '#000000' });
    let number = 0;
    const task = (data) => repo(Task).save({ project, taskCode: `PPP-${++number}`, title: 'T', taskType, priority, status: todo, reporter: ann, position: 0, ...data });

    const pushed = [];
    const gateway = { pushToUser: (userId) => pushed.push(userId), pushUnreadCount() {} };
    const notifications = new NotificationsService(repo(Notification), gateway);
    const inbox = async (type) => (await repo(Notification).find({ where: { type }, relations: { user: true } })).map((n) => n.user.fullName).sort();
    const clear = () => db.query('DELETE FROM notifications');

    await t.test('mentions notify active project members only, once', async () => {
      const work = await task({ assignee: bob });
      const comments = new TaskCommentsService(repo(TaskComment), repo('task_comment_attachments'), repo(Task), repo(User), repo('task_comment_reactions'),
        { createHistory: async () => {} }, notifications, { log: async () => {} }, repo(ProjectMember));
      const at = (...people) => people.map((u) => `<span data-type="mention" data-id="${u.id}">@${u.fullName}</span>`).join(' ');

      const { data } = await comments.createComment(project.id, work.id, { content: `<p>${at(ann, bob, outsider, gone)}</p>` }, ann);
      assert.deepEqual(await inbox('task_mentioned'), ['bob']); // not the author, an outsider or a suspended member
      assert.deepEqual(await inbox('task_commented'), []); // bob is also the assignee and gets one notification, not two
      assert.deepEqual(pushed, [bob.id]);

      await comments.updateComment(project.id, work.id, data.id, { content: `<p>${at(bob, cat)}</p>` }, ann);
      assert.deepEqual(await inbox('task_mentioned'), ['bob', 'cat']); // only cat is new

      await comments.createComment(project.id, work.id, { content: '<p>no mention</p>' }, ann);
      assert.deepEqual(await inbox('task_commented'), ['bob']);

      const broken = new TaskCommentsService(repo(TaskComment), repo('task_comment_attachments'), repo(Task), repo(User), repo('task_comment_reactions'),
        { createHistory: async () => {} }, { notifyTaskMentioned: async () => { throw new Error('down'); }, notifyTaskCommented: async () => {} }, { log: async () => {} }, repo(ProjectMember));
      broken.logger.error = () => {};
      assert.ok((await broken.createComment(project.id, work.id, { content: at(cat) }, ann)).data.id);
      await clear();
    });

    await t.test('reminds each assignee once about unfinished tasks due today or tomorrow', async () => {
      const redis = fakeRedis();
      const reminders = new DueRemindersService(db, redis, notifications);
      reminders.logger.warn = () => {};
      const today = '2027-01-31'; // tomorrow is in the next month
      const soon = await task({ assignee: bob, dueDate: '2027-02-01' });
      await task({ assignee: cat, dueDate: today });
      await task({ assignee: bob, dueDate: '2027-01-24' }); // the oldest overdue day that is still announced
      for (const ignored of [
        { assignee: bob, dueDate: '2027-02-02' }, { assignee: bob, dueDate: '2027-01-23' }, { assignee: bob, dueDate: '2027-01-30', status: done }, { assignee: bob, dueDate: today, status: done },
        { assignee: null, dueDate: today }, { assignee: gone, dueDate: today }, { assignee: outsider, dueDate: today }, { assignee: bob, dueDate: today, deletedAt: new Date() },
      ]) await task(ignored);
      const archived = await repo(Project).save({ name: 'A', projectKey: 'AAA', owner: ann, archivedAt: new Date() });
      await repo(ProjectMember).save({ project: archived, user: bob, role });
      await task({ project: archived, assignee: bob, dueDate: today });

      const failing = new DueRemindersService(db, redis, { notifyTaskDueSoon: async () => { throw new Error('down'); }, notifyTaskOverdue: async () => { throw new Error('down'); } });
      failing.logger.warn = () => {};
      assert.equal(await failing.remind(today), 0);
      assert.equal(await reminders.remind(today), 3); // a failed attempt is retried
      assert.equal(await reminders.remind(today), 0);
      const sent = await repo(Notification).find({ order: { createdAt: 'ASC' } });
      assert.deepEqual(sent.map((n) => n.title), ['Task is overdue', 'Task due today', 'Task due tomorrow']);

      await repo(Task).update(soon.id, { assignee: cat });
      assert.equal(await reminders.remind(today), 1); // the new assignee has not been told yet
      await clear();
    });

    await t.test('a reset link works once and signs every device out', async () => {
      const saved = { ...process.env };
      const sent = [];
      const { createTransport } = nodemailer;
      nodemailer.createTransport = () => ({ sendMail: async (mail) => { sent.push(mail); return { accepted: [mail.to] }; }, close() {} });
      try {
        Object.assign(process.env, { SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'app@example.test', APP_WEB_URL: 'http://localhost:5173' });
        const redis = fakeRedis();
        const users = new UsersService(repo(User), repo(ProjectMember));
        const auth = new AuthService(users, new JwtService({}), redis, repo(ProjectMember), {}, { disconnectUser() {} });
        const reset = new PasswordResetService(users, redis, auth);
        const tokenIn = (mail) => /reset-password#token=([a-f0-9]{64})/.exec(mail.text)[1];
        const invalid = (e) => e.getStatus() === 400 && e.getResponse().error === 'PASSWORD_RESET_INVALID';

        await reset.sendLink('nobody@example.test');
        await reset.sendLink(gone.email);
        assert.equal(sent.length, 0);
        assert.deepEqual(reset.request('nobody@example.test'), reset.request(outsider.email)); // the answer does not reveal accounts

        await reset.sendLink(bob.email);
        await reset.sendLink(bob.email);
        const [older, newer] = sent.filter((mail) => mail.to === bob.email).map(tokenIn);
        assert.ok(![...redis.cache.entries()].flat().some((value) => value.includes(newer))); // only the hash is stored
        await assert.rejects(() => reset.reset({ token: older, newPassword: 'New12345!' }), invalid);

        redis.cache.set(`auth:refresh:${bob.id}:device`, 'x');
        const results = await Promise.allSettled([1, 2].map(() => reset.reset({ token: newer, newPassword: 'New12345!' })));
        assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
        assert.ok(!redis.cache.has(`auth:refresh:${bob.id}:device`));
        const res = { cookie() {}, clearCookie() {} };
        process.env.JWT_ACCESS_SECRET ??= 'a'; process.env.JWT_REFRESH_SECRET ??= 'b';
        await auth.login({ email: bob.email, password: 'New12345!' }, res);

        await reset.sendLink(cat.email);
        const link = tokenIn(sent.at(-1));
        await auth.updateManagedUser(cat.id, { email: 'cat.new@example.test' });
        await assert.rejects(() => reset.reset({ token: link, newPassword: 'New12345!' }), invalid); // sent to the old address

        const before = sent.length;
        for (let i = 0; i < 5; i++) await reset.sendLink(ann.email);
        assert.equal(sent.length - before, 3);
        delete process.env.SMTP_HOST;
        assert.throws(() => reset.request(ann.email), (e) => e.getStatus() === 503);
      } finally {
        nodemailer.createTransport = createTransport;
        for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
        Object.assign(process.env, saved);
      }
    });
  } finally {
    if (db?.isInitialized) await db.destroy();
    if (created) await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await admin.end();
  }
});
