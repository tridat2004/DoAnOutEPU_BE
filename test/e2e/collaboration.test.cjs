const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, existsSync } = require('node:fs');
const { io } = require('socket.io-client');
const { startApp, ok, fails, day, until, UNKNOWN_ID } = require('./harness.cjs');

let t, p;
before(async () => { t = await startApp(); p = await t.newProject(); });
after(() => t?.close());
const inbox = async (client, query = '') => (await ok(client.get(`/notifications?limit=100${query}`))).items;
const about = async (client, task, type) => (await inbox(client)).filter((n) => n.metadataJson?.taskId === task.id && (!type || n.type === type));
const mention = (client) => `<span data-type="mention" data-id="${client.me.id}">@x</span>`;
const commentsUrl = (task) => `${p.url}/tasks/${task.id}/comments`;
const form = (fields, files) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  for (const [name, content] of files) data.append('files', new Blob([content], { type: 'text/plain' }), name);
  return data;
};
const stored = (folder) => (existsSync(`uploads/${folder}`) ? readdirSync(`uploads/${folder}`).length : 0);

test('comments: write, edit, delete, and who may do it', async () => {
  const task = await p.newTask();
  const url = commentsUrl(task);
  const c = await ok(t.as.member.post(url, { content: ' <p>Hello</p> ' }));
  assert.equal(c.content, '<p>Hello</p>');
  for (const bad of [{ content: '' }, { content: '   ' }, { content: null }, {}, { content: 'x'.repeat(3001) }]) {
    await fails(t.as.member.post(url, bad), 400);
    await fails(t.as.member.patch(`${url}/${c.id}`, bad), 400);
  }
  await fails(t.as.viewer.post(url, { content: 'x' }), 403);
  await fails(t.as.manager.patch(`${url}/${c.id}`, { content: 'x' }), 403); // not the author, not the owner
  assert.equal((await ok(t.as.member.patch(`${url}/${c.id}`, { content: 'Edited' }))).content, 'Edited');
  await fails(t.as.member.patch(`${url}/${UNKNOWN_ID}`, { content: 'x' }), 404);
  await fails(t.as.member.post(commentsUrl({ id: UNKNOWN_ID }), { content: 'x' }), 404);
  await fails(t.as.manager.delete(`${url}/${c.id}`), 403);
  await ok(t.as.padmin.delete(`${url}/${c.id}`)); // the project owner moderates
  assert.deepEqual(await ok(t.as.viewer.get(url)), []);
});

test('reactions: one per person and emoji', async () => {
  const task = await p.newTask();
  const c = await ok(t.as.member.post(commentsUrl(task), { content: 'x' }));
  const url = `${commentsUrl(task)}/${c.id}/reactions`;
  await Promise.all([1, 2, 3].map(() => ok(t.as.member.post(url, { emoji: '👍' }))));
  const { reactions } = await ok(t.as.manager.post(url, { emoji: '👍' }));
  assert.deepEqual(reactions, [{ emoji: '👍', count: 2, reactedByMe: true }]);
  await fails(t.as.member.post(url, { emoji: '' }), 400);
  await fails(t.as.viewer.post(url, { emoji: '👍' }), 403);
  await ok(t.as.member.request('DELETE', `${url}?emoji=${encodeURIComponent('👍')}`));
  assert.equal((await ok(t.as.viewer.get(commentsUrl(task))))[0].reactions[0].count, 1);
});

test('comment notifications: assignee and reporter once each, never the author', async () => {
  const task = await p.newTask({ assigneeUserId: t.as.member.me.id }, t.as.manager);
  await ok(t.as.member.post(commentsUrl(task), { content: 'done?' }));
  assert.equal((await about(t.as.manager, task, 'task_commented')).length, 1);
  assert.equal((await about(t.as.member, task, 'task_commented')).length, 0);
  // A mentioned assignee gets the mention instead of a second message.
  await ok(t.as.manager.post(commentsUrl(task), { content: mention(t.as.member) }));
  assert.equal((await about(t.as.member, task, 'task_commented')).length, 0);
  assert.equal((await about(t.as.member, task, 'task_mentioned')).length, 1);
});

test('mentions reach project members only, and an edit only notifies new people', async () => {
  const task = await p.newTask();
  const outsider = await t.newUser();
  const count = async (client) => (await about(client, task, 'task_mentioned')).length;
  const content = `${mention(outsider)} ${mention(t.as.viewer)} ${mention(t.as.viewer)} ${mention(t.as.member)}`;
  const c = await ok(t.as.member.post(commentsUrl(task), { content }));
  assert.deepEqual([await count(outsider), await count(t.as.viewer), await count(t.as.member)], [0, 1, 0]);
  await ok(t.as.member.patch(`${commentsUrl(task)}/${c.id}`, { content: `${content} ${mention(t.as.manager)}` }));
  assert.deepEqual([await count(t.as.viewer), await count(t.as.manager)], [1, 1]);
});

test('assignment, deadline and membership notifications', async () => {
  const user = await t.newUser();
  await ok(t.as.manager.post(`${p.url}/members`, { userId: user.me.id, roleId: t.roles.member }));
  assert.equal((await inbox(user))[0].type, 'project_member_added');
  const task = await p.newTask({ assigneeUserId: user.me.id });
  const url = `${p.url}/tasks/${task.id}`;
  assert.equal((await about(user, task, 'task_assigned')).length, 1);
  await ok(t.as.manager.patch(url, { title: 'no message for this' }));
  await ok(t.as.manager.patch(url, { dueDate: day(20) }));
  assert.equal((await about(user, task)).length, 2);
  assert.equal((await about(user, task, 'task_deadline_changed')).length, 1);
});

test('inbox: read, read all, delete, filters, and nobody else can touch it', async () => {
  const user = await t.newUser();
  await ok(t.as.manager.post(`${p.url}/members`, { userId: user.me.id, roleId: t.roles.member }));
  await p.newTask({ assigneeUserId: user.me.id });
  await p.newTask({ assigneeUserId: user.me.id });
  const unread = async () => (await ok(user.get('/notifications/unread-count'))).unreadCount;
  assert.equal(await unread(), 3);
  const [first] = await inbox(user);
  await fails(t.as.manager.patch(`/notifications/${first.id}/read`), 404);
  await fails(t.as.manager.delete(`/notifications/${first.id}`), 404);
  await ok(user.patch(`/notifications/${first.id}/read`));
  await ok(user.patch(`/notifications/${first.id}/read`));
  assert.equal(await unread(), 2);
  assert.equal((await inbox(user, '&isRead=false')).length, 2);
  assert.equal((await inbox(user, '&isRead=true')).length, 1);
  assert.equal((await inbox(user, '&type=project_member_added')).length, 1);
  assert.equal((await ok(user.delete(`/notifications/${first.id}`))).id, first.id);
  await fails(user.delete(`/notifications/${first.id}`), 404);
  await ok(user.patch('/notifications/read-all'));
  assert.equal(await unread(), 0);
  for (const bad of ['isRead=abc', 'limit=0', 'page=x']) await fails(user.get(`/notifications?${bad}`), 400);
  await fails(user.patch('/notifications/nope/read'), 400);
  await fails(user.delete('/notifications/nope'), 400);
});

test('due reminders: today and tomorrow, once per date, not for finished work', async () => {
  const { DueRemindersService } = require('../../src/modules/reminders/due-reminders.service');
  const reminders = t.app.get(DueRemindersService);
  const q = await t.newProject();
  const make = (days, body = {}) => q.newTask({ dueDate: day(days), assigneeUserId: t.as.member.me.id, ...body });
  const [today, tomorrow, later, done] = [await make(0), await make(1), await make(2), await make(0, { statusId: q.done.status.id })];
  await Promise.all([reminders.remind(), reminders.remind()]);
  const count = async (task) => (await about(t.as.member, task, 'task_due_soon')).length;
  assert.deepEqual([await count(today), await count(tomorrow), await count(later), await count(done)], [1, 1, 0, 0]);
  await ok(t.as.manager.patch(`${q.url}/tasks/${tomorrow.id}`, { dueDate: day(0) }));
  await reminders.remind();
  assert.equal(await count(tomorrow), 2);
});

test('overdue: the assignee hears once per date, and nothing about finished work', async () => {
  const { DueRemindersService } = require('../../src/modules/reminders/due-reminders.service');
  const reminders = t.app.get(DueRemindersService);
  const q = await t.newProject();
  const make = (days, body = {}) => q.newTask({ dueDate: day(days), assigneeUserId: t.as.member.me.id, ...body });
  const [late, done, ancient] = [await make(-1), await make(-1, { statusId: q.done.status.id }), await make(-30)];
  await Promise.all([reminders.remind(), reminders.remind()]);
  await reminders.remind();
  const count = async (task) => (await about(t.as.member, task, 'task_overdue')).length;
  assert.deepEqual([await count(late), await count(done), await count(ancient)], [1, 0, 0]);
  assert.equal((await about(t.as.member, late, 'task_due_soon')).length, 0);
  await ok(t.as.manager.patch(`${q.url}/tasks/${late.id}`, { dueDate: day(-2) }));
  await reminders.remind();
  assert.equal(await count(late), 2);
});

test('finished: the creator hears about it, from the board and from the status list', async () => {
  const q = await t.newProject();
  const count = async (task, who = t.as.manager) => (await about(who, task, 'task_completed')).length;
  const move = (who, task, column) => ok(who.patch(`${q.url}/tasks/${task.id}/move`, { statusId: column.status.id, targetIndex: 0 }));
  const status = (who, task, column) => ok(who.patch(`${q.url}/tasks/${task.id}/status`, { statusId: column.status.id }));

  const task = await q.newTask({ assigneeUserId: t.as.member.me.id }, t.as.manager);
  await move(t.as.member, task, q.doing);
  assert.equal(await count(task), 0);
  await move(t.as.member, task, q.done);
  assert.equal(await count(task), 1);
  assert.equal(await count(task, t.as.member), 0);
  await move(t.as.member, task, q.done); // already there
  assert.equal(await count(task), 1);
  await status(t.as.member, task, q.todo);
  await status(t.as.member, task, q.done);
  assert.equal(await count(task), 2);

  const own = await q.newTask({}, t.as.manager);
  await move(t.as.manager, own, q.done);
  assert.equal(await count(own), 0);

  const guest = await t.newUser();
  const { id } = await ok(t.as.padmin.post(`${q.url}/members`, { userId: guest.me.id, roleId: t.roles.member }));
  const left = await q.newTask({}, guest);
  const members = await ok(t.as.padmin.get(`${q.url}/members`));
  await ok(t.as.padmin.delete(`${q.url}/members/${(members.items ?? members).find((m) => m.user.id === guest.me.id)?.id ?? id}`));
  await move(t.as.member, left, q.done);
  assert.equal(await count(left, guest), 0);
});

test('attachments: upload, list, download with Vietnamese names, delete', async () => {
  const task = await p.newTask();
  const url = `${p.url}/tasks/${task.id}/attachments`;
  const before = stored('task-attachments');
  const files = await ok(t.as.member.post(url, form({}, [['Báo cáo.txt', 'xin chào'], ['b.txt', 'b']])));
  assert.equal(files.length, 2);
  const report = (await ok(t.as.viewer.get(url))).find((f) => f.fileName === 'Báo cáo.txt');
  assert.ok(report, 'the original file name is kept');
  const path = report.fileUrl.replace('/api/v1', '');
  const file = await t.as.viewer.get(path);
  assert.equal(file.buffer.toString('utf8'), 'xin chào');
  assert.match(file.headers.get('content-disposition'), /^attachment/);
  await fails((await t.newUser()).get(path), 403);
  await fails(t.as.nobody.get(path), 401);
  await fails(t.as.viewer.post(url, form({}, [['a.txt', 'a']])), 403);
  await fails(t.as.member.post(url, form({}, [])), 400);
  await fails(t.as.viewer.get(`${url}/${UNKNOWN_ID}/download`), 404);
  for (const f of files) await ok(t.as.member.delete(`${url}/${f.id}`));
  await fails(t.as.viewer.get(path), 404);
  assert.equal(stored('task-attachments'), before);
});

test('uploads that are refused leave no files behind', async () => {
  const before = [stored('task-attachments'), stored('task-comments')];
  const missing = `${p.url}/tasks/${UNKNOWN_ID}`;
  await fails(t.as.member.post(`${missing}/attachments`, form({}, [['a.txt', 'a']])), 404);
  await fails(t.as.member.post(`${missing}/comments`, form({ content: 'x' }, [['a.txt', 'a']])), 404);
  const task = await p.newTask();
  await fails(t.as.member.post(commentsUrl(task), form({ content: ' ' }, [['a.txt', 'a']])), 400);
  await fails(t.as.member.post(`${p.url}/tasks/${task.id}/attachments`, form({}, [['big.bin', Buffer.alloc(20 * 1024 * 1024 + 1)]])), 413);
  await fails(t.as.member.post(commentsUrl(task), form({ content: 'x' }, [['big.bin', Buffer.alloc(10 * 1024 * 1024 + 1)]])), 413);
  await fails(t.as.member.post(`${p.url}/tasks/${task.id}/attachments`, form({}, Array.from({ length: 11 }, (_, i) => [`${i}.txt`, 'a']))), 400);
  assert.deepEqual([stored('task-attachments'), stored('task-comments')], before);
});

test('deleting a comment also deletes its files', async () => {
  const task = await p.newTask();
  const before = stored('task-comments');
  const c = await ok(t.as.member.post(commentsUrl(task), form({ content: 'see file' }, [['a.txt', 'a']])));
  assert.equal(stored('task-comments'), before + 1);
  assert.equal((await t.as.viewer.get(c.attachments[0].fileUrl.replace('/api/v1', ''))).buffer.toString(), 'a');
  await ok(t.as.member.delete(`${commentsUrl(task)}/${c.id}`));
  assert.equal(stored('task-comments'), before);
});

test('realtime: notifications and board changes arrive at once, only for those allowed', async () => {
  const sockets = [];
  const connect = async (client, extraHeaders = {}) => {
    const socket = io(`${t.base}/notifications`, { transports: ['websocket'], reconnection: false, extraHeaders: { ...(client ? { Cookie: client.cookie } : {}), ...extraHeaders } });
    socket.seen = [];
    socket.onAny((event, data) => socket.seen.push({ event, data }));
    sockets.push(socket);
    await new Promise((resolve) => { socket.on('connect', resolve); socket.on('connect_error', resolve); });
    return socket;
  };
  try {
    const outsider = await t.newUser();
    const member = await connect(t.as.member);
    const stranger = await connect(outsider);
    const guest = await connect(null);
    const evil = await connect(t.as.member, { Origin: 'http://evil.example' });
    assert.equal(evil.connected, false);
    await until(() => !guest.connected, 'the guest to be disconnected');
    const join = (socket) => new Promise((resolve) => socket.emit('board:join', { projectId: p.id }, resolve));
    assert.deepEqual(await join(member), { joined: true });
    assert.deepEqual(await join(stranger), { joined: false });
    await p.newTask({ assigneeUserId: t.as.member.me.id });
    const got = (event) => member.seen.filter((x) => x.event === event);
    await until(() => got('board:changed').length, 'board:changed');
    await until(() => got('notification:new').length, 'notification:new');
    assert.deepEqual(stranger.seen.filter((x) => x.event !== 'notification:connected' && x.event !== 'notification:unreadCount'), []);
    const { id } = got('notification:new')[0].data;
    await ok(t.as.member.delete(`/notifications/${id}`));
    await until(() => got('notification:deleted').length, 'notification:deleted');
    assert.ok(JSON.stringify(got('notification:deleted')[0].data).includes(id), 'the event says which notification was deleted');
    await until(() => stranger.seen.some((x) => x.event === 'notification:connected'), 'the stranger to be connected');
    await ok(t.as.sysadmin.patch(`/admin/users/${outsider.me.id}/status`, { isActive: false }));
    await until(() => !stranger.connected, 'the suspended account to be disconnected');
    assert.equal(member.connected, true);
  } finally { for (const s of sockets) s.disconnect(); }
});
