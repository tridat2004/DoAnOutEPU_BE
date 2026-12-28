const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, until, UNKNOWN_ID } = require('./harness.cjs');

let t, p;
before(async () => { t = await startApp(); p = await t.newProject(); });
after(() => t?.close());

test('labels: managers define them, members put them on tasks, the board shows them', async () => {
  const q = await t.newProject();
  const add = (name, color = '#22C55E', who = t.as.manager) => who.post(`${q.url}/labels`, { name, color });
  const bug = await ok(add(' Bug '));
  assert.deepEqual([bug.name, bug.color], ['Bug', '#22c55e']);
  const api = await ok(add('API', '#3b82f6'));
  await fails(add('bug'), 409, 'LABEL_NAME_TAKEN');
  await fails(add('x', '#fff', t.as.member), 403);
  for (const [name, color] of [['', '#ffffff'], ['x'.repeat(41), '#ffffff'], ['x', 'red'], ['x', null]]) await fails(add(name, color), 400);
  const saved = (await Promise.all([1, 2, 3].map(() => add('Same')))).map((r) => r.status);
  assert.deepEqual(saved.sort(), [201, 409, 409]);
  await ok(t.as.manager.post(`${p.url}/labels`, { name: 'Bug', color: '#ef4444' })); // names are per project
  await fails(t.as.manager.patch(`${q.url}/labels/${api.id}`, { name: 'BUG', color: '#3b82f6' }), 409, 'LABEL_NAME_TAKEN');
  assert.equal((await ok(t.as.manager.patch(`${q.url}/labels/${api.id}`, { name: 'Backend', color: '#8b5cf6' }))).name, 'Backend');

  const task = await q.newTask();
  const url = `${q.url}/tasks/${task.id}/labels`;
  const set = (labelIds, who = t.as.member) => who.put(url, { labelIds });
  assert.deepEqual((await ok(set([bug.id, api.id]))).map((l) => l.name), ['Backend', 'Bug']);
  assert.deepEqual((await ok(t.as.viewer.get(url))).length, 2);
  await fails(set([bug.id], t.as.viewer), 403);
  await fails(set([UNKNOWN_ID]), 404, 'LABEL_NOT_FOUND');
  const [foreign] = await ok(t.as.padmin.get(`${p.url}/labels`));
  await fails(set([foreign.id]), 404);
  await fails(t.as.padmin.delete(`${q.url}/labels/${foreign.id}`), 404);
  for (const bad of [[bug.id, bug.id], ['x'], 'x', null]) await fails(set(bad), 400);
  assert.equal((await ok(t.as.viewer.get(url))).length, 2); // refused changes left it alone
  const onBoard = async () => (await ok(t.as.viewer.get(`${q.url}/board`))).columns.flatMap((c) => c.tasks).find((x) => x.id === task.id);
  assert.deepEqual((await onBoard()).labels.map((l) => l.name), ['Backend', 'Bug']);
  await ok(t.as.manager.delete(`${q.url}/labels/${bug.id}`));
  assert.deepEqual((await onBoard()).labels.map((l) => l.name), ['Backend']);
  assert.deepEqual(await ok(set([])), []);
});

test('checklist: order, progress on the board, limits and permissions', async () => {
  const task = await p.newTask();
  const url = `${p.url}/tasks/${task.id}/checklist`;
  const onBoard = async () => (await ok(t.as.viewer.get(`${p.url}/board`))).columns.flatMap((c) => c.tasks).find((x) => x.id === task.id).checklist;
  assert.equal(await onBoard(), null);
  const first = await ok(t.as.member.post(url, { title: ' First ' }));
  assert.deepEqual([first.title, first.isDone], ['First', false]);
  await ok(t.as.member.post(url, { title: 'Second' }));
  assert.equal((await ok(t.as.member.patch(`${url}/${first.id}`, { isDone: true }))).title, 'First');
  assert.deepEqual(await onBoard(), { done: 1, total: 2 });
  assert.equal((await ok(t.as.member.patch(`${url}/${first.id}`, { title: 'Renamed' }))).isDone, true);
  assert.equal((await ok(t.as.member.patch(`${url}/${first.id}`, { isDone: false }))).isDone, false);
  assert.deepEqual((await ok(t.as.viewer.get(url))).map((i) => i.title), ['Renamed', 'Second']);
  for (const bad of [{ title: ' ' }, { title: 'x'.repeat(256) }, { title: null }]) { await fails(t.as.member.post(url, bad), 400); await fails(t.as.member.patch(`${url}/${first.id}`, bad), 400); }
  for (const bad of [{}, { isDone: 'yes' }, { isDone: null }]) await fails(t.as.member.patch(`${url}/${first.id}`, bad), 400);
  const other = await p.newTask();
  await fails(t.as.member.patch(`${p.url}/tasks/${other.id}/checklist/${first.id}`, { isDone: true }), 404, 'CHECKLIST_ITEM_NOT_FOUND');
  await fails(t.as.member.delete(`${p.url}/tasks/${other.id}/checklist/${first.id}`), 404);
  const statuses = (await Promise.all(Array.from({ length: 52 }, (_, i) => t.as.member.post(url, { title: `Item ${i}` })))).map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 201).length, 48);
  assert.equal((await onBoard()).total, 50);
  await ok(t.as.member.delete(`${url}/${first.id}`));
  await fails(t.as.member.delete(`${url}/${first.id}`), 404);
});

test('notification settings: per type, in the app and by email, off by default for email', async () => {
  const person = await t.newUser();
  await ok(t.as.padmin.post(`${p.url}/members`, { userId: person.me.id, roleId: t.roles.member }));
  const url = '/notifications/preferences';
  const all = await ok(person.get(url));
  assert.equal(all.emailAvailable, true);
  assert.equal(all.items.length, 9);
  assert.ok(all.items.every((i) => i.inApp && !i.email));
  const set = (type, inApp, email) => person.put(url, { type, inApp, email });
  const inbox = async (task) => (await ok(person.get('/notifications?limit=100'))).items.filter((n) => n.metadataJson?.taskId === task.id);
  const mails = () => t.smtp.mails.filter((m) => m.to === person.me.email);
  const assign = () => p.newTask({ assigneeUserId: person.me.id });

  assert.equal((await inbox(await assign())).length, 1);
  await ok(set('task_assigned', true, true));
  const both = await assign();
  assert.equal((await inbox(both)).length, 1);
  await until(() => mails().length === 1, 'the email');
  assert.match(mails()[0].text, new RegExp(both.taskCode));
  assert.match(mails()[0].text, new RegExp(`http://localhost:5173/projects/${p.id}/\\S*${both.id}`));
  assert.match(mails()[0].text, /profile-display/);

  await ok(set('task_assigned', false, true)); // email only
  assert.equal((await inbox(await assign())).length, 0);
  await until(() => mails().length === 2, 'the second email');
  await ok(set('task_assigned', false, false));
  const silent = await assign();
  assert.equal((await inbox(silent)).length, 0);
  await ok(t.as.manager.post(`${p.url}/tasks/${silent.id}/comments`, { content: 'hello' }));
  assert.deepEqual((await inbox(silent)).map((n) => n.type), ['task_commented']); // other types are untouched
  assert.equal(mails().length, 2);

  await ok(set('task_assigned', true, true));
  t.smtp.state.reject = true; // a broken mail server does not break assigning
  try { assert.equal((await inbox(await assign())).length, 1); } finally { t.smtp.state.reject = false; }

  await fails(set('nope', true, true), 400);
  for (const bad of ['x', null, undefined]) await fails(set('task_assigned', true, bad), 400);
  assert.deepEqual((await ok(person.get(url))).items.find((i) => i.type === 'task_assigned'), { type: 'task_assigned', inApp: true, email: true });
  assert.ok((await ok(t.as.member.get(url))).items.every((i) => i.inApp && !i.email)); // nobody else's settings moved
});
