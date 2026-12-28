const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, day, monday, UNKNOWN_ID } = require('./harness.cjs');

let t, p, meta;
before(async () => {
  t = await startApp();
  p = await t.newProject();
  const get = (path) => ok(t.as.viewer.get(`/task-meta/${path}`));
  meta = { types: await get('types'), priorities: await get('priorities') };
});
after(() => t?.close());
const tasksUrl = (project = p) => `${project.url}/tasks`;
const priority = (code) => meta.priorities.find((x) => x.code === code);

test('a new task gets the next code, defaults and the reporter', async () => {
  const q = await t.newProject();
  const first = await q.newTask({ title: '  Hello  ', description: '<p>Hi</p>' }, t.as.member);
  assert.equal(first.taskCode, `${q.projectKey}-1`);
  assert.equal(first.title, 'Hello');
  assert.equal(first.priority.code, 'medium');
  assert.equal(first.taskType.code, 'task');
  assert.equal(first.reporter.id, t.as.member.me.id);
  assert.equal(first.assignee, null);
  await ok(t.as.member.delete(`${tasksUrl(q)}/${first.id}`));
  assert.equal((await q.newTask()).taskCode, `${q.projectKey}-2`); // codes are never reused
  const many = await Promise.all(Array.from({ length: 8 }, () => q.newTask()));
  assert.equal(new Set(many.map((x) => x.taskCode)).size, 8);
});

test('task responses never contain password hashes', async () => {
  const q = await t.newProject();
  const task = await q.newTask({ assigneeUserId: t.as.member.me.id });
  const url = `${tasksUrl(q)}/${task.id}`;
  for (const r of [await t.as.viewer.get(url), await t.as.member.patch(url, { title: 'z' }), await t.as.viewer.get(tasksUrl(q)), await t.as.viewer.get(`${q.url}/board`), await t.as.viewer.get(`${q.url}/timeline`), await t.as.viewer.get(`${url}/histories`), await t.as.viewer.get(`${q.url}/members`)])
    assert.doesNotMatch(JSON.stringify(r.json), /passwordHash|\$2[aby]\$/);
});

test('invalid task input is a 400 or 404, never a server error', async () => {
  const create = (fields) => t.as.manager.post(tasksUrl(), { title: 'T', statusId: p.todo.status.id, ...fields });
  for (const bad of [{ title: '' }, { title: '   ' }, { title: null }, { title: 'x'.repeat(256) }, { statusId: undefined }, { statusId: 'x' }, { dueDate: '2026-02-30' }, { dueDate: 'soon' }, { startDate: day(2), dueDate: day(1) },
    { estimatedHours: -1 }, { estimatedHours: 1.5 }, { estimatedHours: 3e9 }, { remainingHours: -1 }, { priorityId: 'x' }, { assigneeUserId: 'x' }, { unknown: 1 }])
    await fails(create(bad), 400);
  for (const missing of [{ statusId: UNKNOWN_ID }, { priorityId: UNKNOWN_ID }, { taskTypeId: UNKNOWN_ID }, { parentTaskId: UNKNOWN_ID }]) await fails(create(missing), 404);
  const other = await t.newProject();
  const board = await ok(t.as.padmin.post(`${other.url}/boards`, { name: 'Own' }));
  await fails(create({ statusId: board.columns[0].status.id }), 404); // a column of another project
  await fails(create({ parentTaskId: (await other.newTask()).id }), 400);
});

test('only active project members can be given a task', async () => {
  const user = await t.newUser();
  const task = await p.newTask();
  const url = `${tasksUrl()}/${task.id}`;
  await fails(t.as.manager.patch(url, { assigneeUserId: user.me.id }), 400, 'TASK_ASSIGNEE_NOT_IN_PROJECT');
  await fails(t.as.manager.post(tasksUrl(), { title: 'x', statusId: p.todo.status.id, assigneeUserId: user.me.id }), 400);
  await fails(t.as.manager.patch(url, { assigneeUserId: UNKNOWN_ID }), 404);
  await ok(t.as.manager.post(`${p.url}/members`, { userId: user.me.id, roleId: t.roles.member }));
  await ok(t.as.manager.patch(url, { assigneeUserId: user.me.id }));
  await ok(t.as.sysadmin.patch(`/admin/users/${user.me.id}/status`, { isActive: false }));
  await ok(t.as.manager.patch(url, { title: 'still editable while its assignee is locked' }));
  const second = await p.newTask();
  await fails(t.as.manager.patch(`${tasksUrl()}/${second.id}`, { assigneeUserId: user.me.id }), 400);
  await fails(t.as.manager.post(tasksUrl(), { title: 'x', statusId: p.todo.status.id, assigneeUserId: user.me.id }), 400);
});

test('editing a task records exactly what changed', async () => {
  const task = await p.newTask({ estimatedHours: 5 });
  const url = `${tasksUrl()}/${task.id}`;
  const patch = (body) => t.as.member.patch(url, body);
  const updated = await ok(patch({ title: 'New title', priorityId: priority('urgent').id, dueDate: day(3), estimatedHours: null, assigneeUserId: t.as.member.me.id }));
  assert.equal(updated.priority.code, 'urgent');
  assert.equal(updated.dueDate, day(3));
  assert.equal(updated.estimatedHours, null);
  const histories = await ok(t.as.viewer.get(`${url}/histories`));
  assert.deepEqual(histories.map((h) => h.fieldName).sort(), ['assignee', 'dueDate', 'estimatedHours', 'priority', 'title']);
  const logs = async () => (await t.as.viewer.get(`${p.url}/activity?actionType=task_updated`)).meta.total;
  const before = await logs();
  await ok(patch({ title: 'New title' }));
  assert.equal(await logs(), before, 'saving without changes is not an activity');
  for (const [field, value] of [['assigneeUserId', null], ['dueDate', null], ['description', null]]) await ok(patch({ [field]: value }));
  const cleared = await ok(t.as.viewer.get(url));
  assert.equal(cleared.assignee, null);
  assert.equal(cleared.dueDate, null);
  for (const bad of [{}, { title: ' ' }, { title: null }, { priorityId: null }, { taskTypeId: null }, { estimatedHours: 3e9 }, { startDate: day(5), dueDate: day(1) }, { statusId: p.done.status.id }]) await fails(patch(bad), 400);
  await fails(t.as.member.patch(`${tasksUrl()}/${UNKNOWN_ID}`, { title: 'x' }), 404);
  await fails(t.as.member.patch(`${tasksUrl()}/nope`, { title: 'x' }), 400);
});

test('two people saving the same task at once: one wins, the other is told to refresh', async () => {
  const task = await p.newTask();
  const url = `${tasksUrl()}/${task.id}`;
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => t.as.member.patch(url, { title: `v${i}` })));
  assert.ok(results.some((r) => r.status === 200));
  for (const r of results) assert.ok([200, 409].includes(r.status), `got ${r.status}`);
  const final = (await ok(t.as.member.get(url))).title;
  assert.ok(results.some((r) => r.status === 200 && r.data.title === final));
});

test('parent tasks: same project only, no loops of any length', async () => {
  const [a, b, c] = [await p.newTask(), await p.newTask(), await p.newTask()];
  const set = (task, parent) => t.as.member.patch(`${tasksUrl()}/${task.id}`, { parentTaskId: parent && parent.id });
  await fails(set(a, a), 400, 'INVALID_PARENT_TASK');
  await ok(set(b, a));
  await ok(set(c, b));
  await fails(set(a, b), 400, 'INVALID_PARENT_TASK');
  await fails(set(a, c), 400, 'INVALID_PARENT_TASK');
  await ok(set(c, null));
  await ok(set(a, c));
  await fails(set(a, { id: UNKNOWN_ID }), 404);
});

test('moving tasks keeps every column in a clean order', async () => {
  const q = await t.newProject();
  const [a, b, c] = [await q.newTask(), await q.newTask(), await q.newTask()];
  const move = (task, column, targetIndex) => t.as.member.patch(`${tasksUrl(q)}/${task.id}/move`, { statusId: column.status.id, targetIndex });
  const order = async (column) => {
    const board = await ok(t.as.viewer.get(`${q.url}/board`));
    const { tasks } = board.columns.find((x) => x.id === column.id);
    assert.deepEqual(tasks.map((x) => x.position), tasks.map((_, i) => i));
    return tasks.map((x) => x.id);
  };
  await ok(move(c, q.todo, 0));
  assert.deepEqual(await order(q.todo), [c.id, a.id, b.id]);
  await ok(move(a, q.doing, 99)); // past the end means last
  assert.deepEqual(await order(q.todo), [c.id, b.id]);
  await ok(move(b, q.doing, 0));
  assert.deepEqual(await order(q.doing), [b.id, a.id]);
  await ok(t.as.member.patch(`${tasksUrl(q)}/${c.id}/status`, { statusId: q.done.status.id }));
  assert.deepEqual(await order(q.done), [c.id]);
  await ok(t.as.manager.delete(`${tasksUrl(q)}/${b.id}`));
  assert.deepEqual(await order(q.doing), [a.id]);
  for (const bad of [{ targetIndex: -1 }, { targetIndex: 1.5 }, { statusId: 'x' }]) await fails(t.as.member.patch(`${tasksUrl(q)}/${a.id}/move`, { statusId: q.todo.status.id, targetIndex: 0, ...bad }), 400);
  await fails(move(a, { status: { id: UNKNOWN_ID } }, 0), 404);
  await fails(move({ id: UNKNOWN_ID }, q.todo, 0), 404);
  const more = await Promise.all(Array.from({ length: 6 }, () => q.newTask()));
  await Promise.all(more.map((task) => ok(move(task, q.doing, 0))));
  assert.equal((await order(q.doing)).length, 7);
});

test('a column limit holds for create, move and restore, also in parallel', async () => {
  const q = await t.newProject();
  await ok(t.as.manager.patch(`${q.url}/boards/${q.board.id}/columns/${q.doing.id}`, { wipLimit: 2 }));
  const create = () => t.as.member.post(tasksUrl(q), { title: 'x', statusId: q.doing.status.id });
  const results = await Promise.all(Array.from({ length: 6 }, create));
  assert.equal(results.filter((r) => r.status < 300).length, 2);
  for (const r of results.filter((x) => x.status >= 300)) assert.equal(r.error, 'BOARD_COLUMN_WIP_LIMIT_REACHED');
  const inside = results.find((r) => r.status < 300).data;
  const outside = await q.newTask();
  const move = (task, column) => t.as.member.patch(`${tasksUrl(q)}/${task.id}/move`, { statusId: column.status.id, targetIndex: 1 });
  await fails(move(outside, q.doing), 409, 'BOARD_COLUMN_WIP_LIMIT_REACHED');
  await ok(move(inside, q.doing)); // reordering inside a full column is fine
  await ok(t.as.member.delete(`${tasksUrl(q)}/${inside.id}`));
  await ok(move(outside, q.doing));
  await fails(t.as.member.post(`${tasksUrl(q)}/${inside.id}/restore`), 409, 'BOARD_COLUMN_WIP_LIMIT_REACHED');
});

test('members delete and restore only the tasks they created; managers any', async () => {
  const mine = await p.newTask({}, t.as.member);
  const theirs = await p.newTask({}, t.as.manager);
  const url = (task) => `${tasksUrl()}/${task.id}`;
  await fails(t.as.member.delete(url(theirs)), 403, 'PROJECT_PERMISSION_DENIED');
  await ok(t.as.member.delete(url(mine)));
  await fails(t.as.viewer.get(url(mine)), 404);
  await fails(t.as.member.delete(url(mine)), 404);
  await ok(t.as.manager.delete(url(theirs)));
  const trash = async (who) => (await ok(t.as[who].get(`${tasksUrl()}/trash?limit=100`))).map((x) => x.id);
  assert.ok((await trash('member')).includes(mine.id) && !(await trash('member')).includes(theirs.id));
  assert.ok((await trash('manager')).includes(mine.id) && (await trash('manager')).includes(theirs.id));
  await fails(t.as.viewer.get(`${tasksUrl()}/trash`), 403);
  await fails(t.as.member.post(`${url(theirs)}/restore`), 403);
  await ok(t.as.manager.post(`${url(theirs)}/restore`));
  await ok(t.as.member.post(`${url(mine)}/restore`));
  await ok(t.as.member.get(url(mine)));
});

test('list filters: keyword is literal, dates, assignee, status, overdue and due soon', async () => {
  const q = await t.newProject();
  const odd = await q.newTask({ title: '100% done_ish' });
  const late = await q.newTask({ dueDate: day(-1), assigneeUserId: t.as.member.me.id });
  const today = await q.newTask({ dueDate: day(0), priorityId: priority('high').id });
  const soon = await q.newTask({ dueDate: day(7) });
  await q.newTask({ dueDate: day(-1), statusId: q.done.status.id });
  await q.newTask({ dueDate: day(8) });
  const list = async (query) => (await ok(t.as.member.get(`${tasksUrl(q)}?limit=100&${query}`))).map((x) => x.id).sort();
  const ids = (...tasks) => tasks.map((x) => x.id).sort();
  assert.deepEqual(await list('keyword=%25'), ids(odd));
  assert.deepEqual(await list('keyword=_ISH'), ids(odd));
  assert.deepEqual(await list(`keyword=${odd.taskCode}`), ids(odd));
  assert.deepEqual(await list('quickFilter=overdue'), ids(late));
  assert.deepEqual(await list('quickFilter=due_soon'), ids(today, soon));
  assert.deepEqual(await list('quickFilter=mine'), ids(late));
  assert.deepEqual(await list(`assigneeUserId=${t.as.member.me.id}`), ids(late));
  assert.deepEqual(await list(`priorityId=${priority('high').id}`), ids(today));
  assert.deepEqual(await list(`dueFrom=${day(0)}&dueTo=${day(7)}`), ids(today, soon));
  assert.equal((await list(`statusId=${q.todo.status.id}`)).length, 5);
  const page = await t.as.member.get(`${tasksUrl(q)}?limit=4&page=2`);
  assert.equal(page.data.length, 2);
  assert.equal(page.meta.total, 6);
  for (const bad of ['quickFilter=x', 'statusId=x', 'limit=0', 'limit=101', 'dueFrom=2026-02-30', `dueFrom=${day(2)}&dueTo=${day(1)}`]) await fails(t.as.member.get(`${tasksUrl(q)}?${bad}`), 400);
});

test('overload across projects needs an explicit confirmation, on every way to assign', async () => {
  const user = await t.newUser();
  const [a, b] = [await t.newProject(), await t.newProject()];
  for (const project of [a, b]) await ok(t.as.padmin.post(`${project.url}/members`, { userId: user.me.id, roleId: t.roles.member }));
  const week = { startDate: day(monday()), dueDate: day(monday() + 4), estimatedHours: 35, assigneeUserId: user.me.id };
  await a.newTask(week);
  // 7 + 7 = 14 hours a day against a capacity of 8: 30 hours over in the week (the example in the business document).
  const blocked = await fails(t.as.padmin.post(tasksUrl(b), { title: 'x', statusId: b.todo.status.id, ...week }), 409, 'CAPACITY_OVERLOAD');
  assert.match(blocked.json.message, /5 working days by about 30 hours/);
  await b.newTask({ ...week, allowOverload: true });
  await b.newTask({ ...week, statusId: b.done.status.id }); // finished work takes no time
  const { assigneeUserId, ...unassigned } = week;
  const free = await b.newTask(unassigned);
  const url = `${tasksUrl(b)}/${free.id}`;
  const preview = await ok(t.as.padmin.post(`${url}/capacity-preview`, { assigneeUserId }));
  assert.equal(preview.capacity.overbookedDays, 5);
  await fails(t.as.padmin.patch(url, { assigneeUserId }), 409, 'CAPACITY_OVERLOAD');
  assert.equal((await ok(t.as.padmin.get(url))).assignee, null, 'a refused assignment changes nothing');
  await ok(t.as.padmin.patch(url, { assigneeUserId, allowOverload: true }));
  await ok(t.as.padmin.patch(url, { title: 'other fields need no confirmation' }));
  await fails(t.as.padmin.patch(url, { estimatedHours: 60 }), 409, 'CAPACITY_OVERLOAD');
  const summary = await ok(t.as.viewer.get(`${b.url}/capacity-summary`));
  assert.ok(summary.members.find((m) => m.id === user.me.id));
  await fails(t.as.padmin.post(`${url}/capacity-preview`, { assigneeUserId: (await t.newUser()).me.id }), 400);
  await ok(t.as.padmin.patch(`${a.url}/archive`)); // archived projects no longer count
  assert.ok((await ok(t.as.padmin.post(`${url}/capacity-preview`, { assigneeUserId }))).capacity.overloadHours < 65);
});

test('two managers filling the same person at once cannot both pass the overload check', async () => {
  const user = await t.newUser();
  await ok(t.as.padmin.post(`${p.url}/members`, { userId: user.me.id, roleId: t.roles.member }));
  const body = { title: 'x', statusId: p.todo.status.id, startDate: day(monday()), dueDate: day(monday() + 4), estimatedHours: 35, assigneeUserId: user.me.id };
  const other = await t.newProject();
  await ok(t.as.padmin.post(`${other.url}/members`, { userId: user.me.id, roleId: t.roles.member }));
  const results = await Promise.all([t.as.manager.post(tasksUrl(), body), t.as.padmin.post(tasksUrl(other), { ...body, statusId: other.todo.status.id })]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('timeline returns every task with its dates', async () => {
  const q = await t.newProject();
  const task = await q.newTask({ startDate: day(0), dueDate: day(2) });
  const { items, statuses } = await ok(t.as.viewer.get(`${q.url}/timeline`));
  assert.deepEqual([items[0].id, items[0].startDate, items[0].dueDate], [task.id, day(0), day(2)]);
  assert.equal(statuses.length, 3);
});

test('shared task settings: everyone reads, only system admins add', async () => {
  const code = t.unique('c').toLowerCase();
  for (const [path, body] of [['types', { code, name: 'N' }], ['statuses', { code, name: 'N', position: 9 }], ['priorities', { code, name: 'N', weight: 9 }]]) {
    await fails(t.as.manager.post(`/task-meta/${path}`, body), 403);
    await ok(t.as.sysadmin.post(`/task-meta/${path}`, body));
    await fails(t.as.sysadmin.post(`/task-meta/${path}`, body), 409);
    await fails(t.as.sysadmin.post(`/task-meta/${path}`, { ...body, code: 'Bad Code' }), 400);
    await fails(t.as.sysadmin.post(`/task-meta/${path}`, { ...body, code: `${code}2`, name: '  ' }), 400);
  }
});

test('a description changed by someone else meanwhile is not overwritten without a warning', async () => {
  const project = await t.newProject();
  const task = await project.newTask({ description: 'Original' });
  const url = `${project.url}/tasks/${task.id}`;
  await ok(t.as.manager.patch(url, { description: 'By the manager', previousDescription: 'Original' }));
  await fails(t.as.member.patch(url, { description: 'By the member', previousDescription: 'Original' }), 409, 'TASK_DESCRIPTION_CHANGED');
  assert.equal((await ok(t.as.member.get(url))).description, 'By the manager');
  await ok(t.as.member.patch(url, { description: 'By the member', previousDescription: 'By the manager' }));
  await ok(t.as.member.patch(url, { description: '', previousDescription: 'By the member' }));
  await ok(t.as.member.patch(url, { description: 'Starting from nothing', previousDescription: '' }));
  await fails(t.as.member.patch(url, { description: 'x', previousDescription: 5 }), 400);
});
