const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, day, UNKNOWN_ID } = require('./harness.cjs');

let t;
before(async () => { t = await startApp(); });
after(() => t?.close());

test('creating a project gives the owner full rights and a board with three columns', async () => {
  const owner = await t.newUser();
  const key = t.unique('N').toUpperCase();
  const p = await ok(owner.post('/projects', { name: '  Shop  ', projectKey: key, description: ' About ', startDate: day(), endDate: day() }));
  assert.equal(p.name, 'Shop');
  assert.equal(p.status, 'PLANNING');
  const detail = await ok(owner.get(`/projects/${p.id}`));
  assert.equal(detail.owner.id, owner.me.id);
  assert.equal(detail.myPermissions.length, 11);
  const { columns } = await ok(owner.get(`/projects/${p.id}/board`));
  assert.deepEqual(columns.map((c) => c.name), ['To Do', 'In Progress', 'Done']);
});

test('invalid project input is a 400, never a server error', async () => {
  const create = (fields) => t.as.padmin.post('/projects', { name: 'P', projectKey: t.unique('B').toUpperCase(), ...fields });
  for (const bad of [{ name: '' }, { name: '   ' }, { name: null }, { name: 'x'.repeat(151) }, { projectKey: 'lower' }, { projectKey: '' }, { projectKey: 'A B' }, { projectKey: 'A'.repeat(21) }, { description: 'x'.repeat(1001) },
    { startDate: '2026-02-30' }, { startDate: '2026-W05' }, { startDate: 'soon' }, { startDate: day(1), endDate: day() }, { status: 'NOPE' }, { ownerId: UNKNOWN_ID }])
    await fails(create(bad), 400, 'VALIDATION_ERROR');
});

test('a project key can be used once, also after the project was deleted', async () => {
  const p = await t.newProject();
  const again = () => t.as.manager.post('/projects', { name: 'Copy', projectKey: p.projectKey });
  await fails(again(), 409, 'PROJECT_KEY_ALREADY_EXISTS');
  await ok(t.as.padmin.delete(p.url));
  await fails(again(), 409, 'PROJECT_KEY_ALREADY_EXISTS');
});

test('updating a project: partial changes, clearing dates, rejected values', async () => {
  const p = await t.newProject({ description: 'Old', startDate: day(), endDate: day(10) });
  const patch = (body) => t.as.manager.patch(p.url, body);
  assert.equal((await ok(patch({ name: ' Renamed ' }))).name, 'Renamed');
  assert.equal((await ok(patch({ status: 'COMPLETED' }))).status, 'COMPLETED');
  assert.equal((await ok(patch({ startDate: null, endDate: null }))).startDate, null);
  await ok(patch({ description: '' }));
  assert.ok(!(await ok(t.as.manager.get(p.url))).description);
  await ok(patch({ startDate: day(5) }));
  for (const bad of [{}, { name: ' ' }, { name: null }, { description: null }, { status: null }, { description: 'x'.repeat(1001) }, { endDate: day(4) }, { endDate: '2026-02-30' }, { projectKey: 'NEW' }])
    await fails(patch(bad), 400);
});

test('archived projects are read-only for members but not for system admins', async () => {
  const p = await t.newProject();
  const task = await p.newTask();
  await ok(t.as.manager.patch(`${p.url}/archive`));
  await ok(t.as.sysadmin.patch(`${p.url}/archive`)); // repeating is harmless
  assert.ok((await ok(t.as.member.get(p.url))).myPermissions.every((code) => code.endsWith('.view')));
  await ok(t.as.member.get(`${p.url}/tasks`));
  for (const call of [
    t.as.manager.post(`${p.url}/tasks`, { title: 'x', statusId: p.todo.status.id }),
    t.as.manager.patch(`${p.url}/tasks/${task.id}`, { title: 'x' }),
    t.as.manager.patch(p.url, { name: 'x' }),
    t.as.member.post(`${p.url}/tasks/${task.id}/comments`, { content: 'x' }),
    t.as.manager.post(`${p.url}/boards`, { name: 'x' }),
    t.as.manager.patch(`${p.url}/unarchive`),
  ]) await fails(call, 403, 'PROJECT_ARCHIVED');
  await ok(t.as.sysadmin.patch(`${p.url}/unarchive`));
  await ok(t.as.manager.patch(`${p.url}/tasks/${task.id}`, { title: 'works again' }));
});

test('deleting hides a project from everyone; only a system admin restores it, with its data', async () => {
  const p = await t.newProject();
  const task = await p.newTask();
  await ok(t.as.manager.delete(p.url));
  for (const who of ['padmin', 'member', 'sysadmin']) {
    const result = await t.as[who].get(p.url);
    assert.ok([403, 404].includes(result.status), `${who} got ${result.status}`);
    assert.ok(!(await ok(t.as[who].get(`/projects?keyword=${p.projectKey}`))).length);
  }
  const writes = [
    t.as.padmin.post(`${p.url}/tasks`, { title: 'x', statusId: p.todo.status.id }),
    t.as.padmin.patch(`${p.url}/tasks/${task.id}`, { title: 'x' }),
    t.as.padmin.delete(`${p.url}/tasks/${task.id}`),
    t.as.padmin.post(`${p.url}/tasks/${task.id}/comments`, { content: 'x' }),
  ];
  for (const write of writes) { const { status } = await write; assert.ok([403, 404].includes(status), `write on a deleted project got ${status}`); }
  await ok(t.as.member.get('/auth/me')); // members of a deleted project can still use the app
  await fails(t.as.padmin.get('/admin/projects/trash'), 403);
  await fails(t.as.padmin.post(`${p.url}/restore`), 403);
  const trash = await ok(t.as.sysadmin.get(`/admin/projects/trash?keyword=${p.projectKey}`));
  assert.equal(trash[0].deletedBy.id, t.as.manager.me.id);
  await ok(t.as.sysadmin.post(`${p.url}/restore`));
  await ok(t.as.sysadmin.post(`${p.url}/restore`));
  assert.equal((await ok(t.as.member.get(`${p.url}/tasks/${task.id}`))).id, task.id);
});

test('members: add, change role, remove, leave; the owner is protected', async () => {
  const p = await t.newProject({}, ['manager', 'viewer']);
  const user = await t.newUser();
  const url = `${p.url}/members`;
  const add = (body) => t.as.manager.post(url, body);
  const member = await ok(add({ userId: user.me.id, roleId: t.roles.viewer }));
  await fails(add({ userId: user.me.id, roleId: t.roles.member }), 409, 'PROJECT_MEMBER_ALREADY_EXISTS');
  await fails(add({ userId: UNKNOWN_ID, roleId: t.roles.member }), 404);
  await fails(add({ userId: t.as.member.me.id, roleId: UNKNOWN_ID }), 404);
  await fails(add({ userId: 'x', roleId: t.roles.member }), 400);
  await fails(user.post(`${p.url}/tasks`, { title: 'x', statusId: p.todo.status.id }), 403, 'PROJECT_PERMISSION_DENIED');
  await ok(t.as.manager.patch(`${url}/${member.id}/role`, { roleId: t.roles.member }));
  await p.newTask({}, user); // the new role applies at once
  await fails(t.as.manager.patch(`${url}/${member.id}/role`, { roleId: null }), 400);
  await fails(t.as.manager.patch(`${url}/${UNKNOWN_ID}/role`, { roleId: t.roles.member }), 404);
  await fails(t.as.manager.patch(`${url}/not-a-uuid/role`, { roleId: t.roles.member }), 400);

  const owner = (await ok(t.as.manager.get(url))).find((m) => m.user.id === t.as.padmin.me.id);
  await fails(t.as.manager.patch(`${url}/${owner.id}/role`, { roleId: t.roles.viewer }), 400);
  await fails(t.as.manager.delete(`${url}/${owner.id}`), 400);
  await fails(t.as.padmin.post(`${p.url}/leave`), 400);

  const removed = await ok(t.as.manager.delete(`${url}/${member.id}`));
  assert.equal(removed.id, member.id);
  await fails(user.get(p.url), 403, 'PROJECT_MEMBERSHIP_REQUIRED');
  await ok(t.as.viewer.post(`${p.url}/leave`));
  await fails(t.as.viewer.get(p.url), 403, 'PROJECT_MEMBERSHIP_REQUIRED');
  const log = await ok(t.as.manager.get(`${p.url}/activity?actionType=project_member_removed`));
  assert.equal(log.length, 2);
  for (const entry of log) assert.ok(entry.targetId && entry.metadata.memberId, 'the log must say who was removed');
});

test('a locked account cannot be added to a project', async () => {
  const p = await t.newProject();
  const user = await t.newUser();
  await ok(t.as.sysadmin.patch(`/admin/users/${user.me.id}/status`, { isActive: false }));
  const result = await t.as.manager.post(`${p.url}/members`, { userId: user.me.id, roleId: t.roles.member });
  assert.ok([400, 403].includes(result.status));
});

test('project list: only my projects, literal search, bounded pages', async () => {
  const p = await t.newProject({ name: '50% off_sale' }, ['member']);
  await t.newProject({ name: 'Plain' }, ['member']);
  const find = (who, keyword) => ok(t.as[who].get(`/projects?keyword=${encodeURIComponent(keyword)}`));
  for (const who of ['member', 'sysadmin']) {
    assert.deepEqual((await find(who, '%')).map((x) => x.id), [p.id], who);
    assert.deepEqual((await find(who, 'OFF_S')).map((x) => x.id), [p.id], who);
    assert.deepEqual((await find(who, p.projectKey.toLowerCase())).map((x) => x.id), [p.id], who);
  }
  assert.deepEqual(await find('manager', '50%'), []);
  const page = await t.as.sysadmin.get('/projects?limit=1&page=2');
  assert.equal(page.data.length, 1);
  assert.ok(page.meta.totalPages >= 2);
  for (const bad of ['limit=0', 'limit=1000', 'page=-1', 'sort=x']) await fails(t.as.member.get(`/projects?${bad}`), 400);
});

test('boards: unique names, default board survives, only empty boards can go', async () => {
  const p = await t.newProject();
  const url = `${p.url}/boards`;
  const create = (name) => t.as.manager.post(url, { name });
  const second = await ok(create(' Second '));
  assert.equal(second.board.name, 'Second');
  assert.deepEqual(second.columns.map((c) => c.name), ['To Do', 'In Progress', 'Done']);
  await fails(create('second'), 409);
  for (const bad of ['', '   ', null, 'x'.repeat(151)]) await fails(create(bad), 400);
  await fails(t.as.manager.patch(`${url}/${second.board.id}`, { name: 'MAIN BOARD' }), 409);
  await fails(t.as.manager.patch(`${url}/${second.board.id}`, { name: '  ' }), 400);
  await ok(t.as.manager.patch(`${url}/${second.board.id}`, { name: 'Renamed' }));
  await p.newTask({ statusId: second.columns[0].status.id });
  await fails(t.as.manager.delete(`${url}/${second.board.id}`), 400, 'BOARD_NOT_EMPTY');
  await ok(t.as.manager.delete(`${url}/${p.board.id}`)); // the default one, empty: the next board takes over
  assert.equal((await ok(t.as.viewer.get(`${p.url}/board`))).board.id, second.board.id);
  await fails(t.as.manager.delete(`${url}/${second.board.id}`), 400, 'BOARD_MUST_REMAIN');
  await fails(t.as.manager.get(`${url}/${UNKNOWN_ID}`), 404);
  await fails(t.as.manager.get(`${url}/nope`), 400);
});

test('columns: add, rename, recolour, limit, reorder and delete', async () => {
  const p = await t.newProject();
  const url = `${p.url}/boards/${p.board.id}/columns`;
  const review = await ok(t.as.manager.post(url, { name: 'Review', color: '#aabbcc', wipLimit: 2 }));
  assert.equal(review.color, '#AABBCC');
  assert.equal(review.position, 3);
  await fails(t.as.manager.post(url, { name: 'review' }), 409);
  for (const bad of [{ name: '' }, { name: '  ' }, { name: 'A', color: 'red' }, { name: 'A', wipLimit: 0 }, { name: 'A', wipLimit: 1.5 }]) await fails(t.as.manager.post(url, bad), 400);
  const patch = (body, id = review.id) => t.as.manager.patch(`${url}/${id}`, body);
  await ok(patch({ name: 'REVIEW' }));
  assert.equal((await ok(patch({ wipLimit: null }))).wipLimit, null);
  for (const bad of [{}, { name: null }, { name: ' ' }, { color: null }, { wipLimit: -1 }]) await fails(patch(bad), 400);
  await fails(patch({ name: 'To Do' }), 409);
  await fails(patch({ name: 'A' }, UNKNOWN_ID), 404);

  const ids = [review.id, p.done.id, p.doing.id, p.todo.id];
  const reorder = (columnIds) => t.as.manager.patch(`${url}/reorder`, { columnIds });
  assert.deepEqual((await ok(reorder(ids))).columns.map((c) => c.id), ids);
  for (const bad of [[], ids.slice(1), [ids[0], ids[0], ids[1], ids[2]], [...ids.slice(1), UNKNOWN_ID]]) await fails(reorder(bad), 400);

  const task = await p.newTask({ statusId: p.doing.status.id });
  await fails(t.as.manager.delete(`${url}/${p.doing.id}`), 400, 'BOARD_COLUMN_NOT_EMPTY');
  await ok(t.as.manager.delete(`${p.url}/tasks/${task.id}`));
  await fails(t.as.manager.delete(`${url}/${p.doing.id}`), 400, 'BOARD_COLUMN_NOT_EMPTY'); // still in the trash
  for (const id of [review.id, p.done.id, p.todo.id]) await ok(t.as.manager.delete(`${url}/${id}`));
  await fails(t.as.manager.delete(`${url}/${p.doing.id}`), 400, 'BOARD_COLUMN_MUST_REMAIN');
});

test('finished work stays finished after its column is recoloured or renamed, and on extra boards', async () => {
  const p = await t.newProject();
  const url = `${p.url}/boards/${p.board.id}/columns`;
  const late = { dueDate: day(-3), assigneeUserId: t.as.member.me.id };
  await p.newTask({ ...late, statusId: p.done.status.id });
  const check = async (when, doneTasks) => {
    const dashboard = await ok(t.as.viewer.get(`${p.url}/dashboard`));
    assert.equal(dashboard.dueSummary.overdueTasks, 0, `overdue ${when}`);
    const mine = dashboard.workloadSummary.find((w) => w.user.id === t.as.member.me.id);
    assert.deepEqual(mine.workload, { totalAssignedTasks: doneTasks, openTasks: 0, doneTasks }, when);
    assert.equal(dashboard.taskSummary.byStatus.filter((s) => s.isDone).reduce((n, s) => n + s.count, 0), doneTasks, `done count ${when}`);
    assert.deepEqual(await ok(t.as.viewer.get(`${p.url}/tasks?quickFilter=overdue`)), [], `overdue list ${when}`);
    assert.equal((await ok(t.as.viewer.get(`${p.url}/capacity-summary`))).overdue, 0, `capacity ${when}`);
  };
  await check('at first', 1);
  await ok(t.as.manager.patch(`${url}/${p.done.id}`, { color: '#123456' }));
  await check('after recolouring', 1);
  await ok(t.as.manager.patch(`${url}/${p.done.id}`, { name: 'Finished' }));
  await check('after renaming', 1);
  assert.equal((await ok(t.as.viewer.get(`${p.url}/tasks`)))[0].status.name, 'Finished');
  const second = await ok(t.as.manager.post(`${p.url}/boards`, { name: 'Second' }));
  assert.deepEqual(second.columns.map((c) => c.status.isDone), [false, false, true]);
  await p.newTask({ ...late, statusId: second.columns[2].status.id });
  await check('on a second board', 2);
  // Another project keeps its own column untouched.
  const other = await t.newProject();
  assert.equal(other.done.name, 'Done');
});

test('activity: newest first, filtered, and only visible to the right people', async () => {
  const p = await t.newProject();
  await p.newTask();
  const all = await t.as.viewer.get(`${p.url}/activity?limit=2`);
  assert.equal(all.data.length, 2);
  assert.equal(all.data[0].actionType, 'task_created');
  assert.ok(all.meta.total >= 5);
  await fails(t.as.manager.get('/activity'), 403);
  await ok(t.as.sysadmin.get('/activity'));
  await fails((await t.newUser()).get(`${p.url}/activity`), 403);
  await fails(t.as.viewer.get(`${p.url}/activity?limit=0`), 400);
});

test('someone who leaves keeps their name on tasks, comments and history, and the work can be handed over', async () => {
  const p = await t.newProject({}, ['manager', 'member']);
  const leaver = await t.newUser({ fullName: 'Former Colleague' });
  const { id } = await ok(t.as.padmin.post(`${p.url}/members`, { userId: leaver.me.id, roleId: t.roles.member }));
  const [open, done] = [await p.newTask({ assigneeUserId: leaver.me.id }), await p.newTask({ assigneeUserId: leaver.me.id, statusId: p.done.status.id })];
  const url = `${p.url}/tasks/${open.id}`;
  await ok(leaver.post(`${url}/comments`, { content: '<p>my note</p>' }));
  await ok(leaver.patch(url, { title: 'Renamed by the leaver' }));
  await ok(t.as.padmin.delete(`${p.url}/members/${id}`));

  await fails(leaver.get(url), 403);
  for (const task of [open, done]) assert.equal((await ok(t.as.member.get(`${p.url}/tasks/${task.id}`))).assignee.fullName, 'Former Colleague');
  assert.equal((await ok(t.as.member.get(`${url}/comments`)))[0].author.fullName, 'Former Colleague');
  assert.ok((await ok(t.as.member.get(`${url}/histories`))).some((h) => h.changedBy.fullName === 'Former Colleague'));

  await ok(t.as.manager.patch(url, { title: 'Still editable' }));
  await fails(t.as.manager.patch(`${p.url}/tasks/${(await p.newTask()).id}`, { assigneeUserId: leaver.me.id }), 400);
  await ok(t.as.manager.patch(url, { assigneeUserId: t.as.member.me.id }));
  assert.ok((await ok(t.as.manager.get(`${url}/histories`))).some((h) => h.fieldName === 'assignee' && h.oldValue === 'Former Colleague'));
});

test('the project list shows task progress to members and system admins', async () => {
  const p = await t.newProject({}, ['member']);
  await p.newTask({ dueDate: day(-1) });
  await p.newTask({ dueDate: day() });
  await p.newTask({ dueDate: day(-1), statusId: p.done.status.id });
  await ok(t.as.padmin.delete(`${p.url}/tasks/${(await p.newTask({ dueDate: day(-1) })).id}`));
  const empty = await t.newProject({}, ['member']);
  for (const who of [t.as.member, t.as.sysadmin]) {
    const find = async (project) => (await ok(who.get(`/projects?keyword=${project.projectKey}`))).find((x) => x.id === project.id).taskProgress;
    assert.deepEqual(await find(p), { total: 3, done: 1, overdue: 1 });
    assert.deepEqual(await find(empty), { total: 0, done: 0, overdue: 0 });
  }
});

test('the same thing created several times at once is made once; the rest get 409, not 500', async () => {
  const p = await t.newProject();
  const { padmin, sysadmin } = t.as;
  const user = await t.newUser();
  const board = `${p.url}/boards/${p.board.id}`;
  const key = t.unique('K').toUpperCase().slice(0, 10);
  const code = t.unique('code').toLowerCase();
  const extra = [await ok(padmin.post(`${p.url}/boards`, { name: 'Rename 1' })), await ok(padmin.post(`${p.url}/boards`, { name: 'Rename 2' }))];
  const cases = {
    PROJECT_KEY_ALREADY_EXISTS: () => padmin.post('/projects', { name: 'Same', projectKey: key }),
    PROJECT_MEMBER_ALREADY_EXISTS: () => padmin.post(`${p.url}/members`, { userId: user.me.id, roleId: t.roles.member }),
    BOARD_ALREADY_EXISTS: () => padmin.post(`${p.url}/boards`, { name: 'Second' }),
    BOARD_COLUMN_ALREADY_EXISTS: () => padmin.post(`${board}/columns`, { name: 'QA' }),
    TASK_TYPE_ALREADY_EXISTS: () => sysadmin.post('/task-meta/types', { code, name: 'T' }),
  };
  for (const [error, run] of Object.entries(cases)) {
    const results = await Promise.all(Array.from({ length: 5 }, run));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409], error);
    for (const r of results.filter((r) => r.status === 409)) assert.equal(r.error, error);
  }
  const renamed = await Promise.all(extra.map((b) => padmin.patch(`${p.url}/boards/${(b.board ?? b).id}`, { name: 'Same name' })));
  assert.deepEqual(renamed.map((r) => r.status).sort(), [200, 409]);
  assert.equal(renamed.find((r) => r.status === 409).error, 'BOARD_ALREADY_EXISTS');
});
