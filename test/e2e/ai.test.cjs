const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, day, monday, UNKNOWN_ID } = require('./harness.cjs');

let t, react;
before(async () => { t = await startApp(); react = (await ok(t.as.member.get('/skills'))).find((s) => s.name === 'React'); });
beforeEach(() => t.ai.reset());
after(() => t?.close());

const setSkill = async (client, level, availabilityHours = 40) => {
  const { fullName, bio, version } = await ok(client.get('/users/me/profile'));
  await ok(client.patch('/users/me/profile', { fullName, bio, version, availabilityHours, skills: level ? [{ skillId: react.id, level }] : [] }));
};
const confirm = async (project, task, skills = [{ skillId: react.id, level: 4 }], who = t.as.manager) => {
  const url = `${project.url}/tasks/${task.id}/skills`;
  const { contentVersion, revision } = await ok(who.get(url));
  return ok(who.put(url, { contentVersion, revision, skills }));
};
/** A project with a strong (ann) and a weaker (bob) React developer, and one task that needs React. */
const setup = async () => {
  const p = await t.newProject({}, ['manager']);
  const [ann, bob] = [await t.newUser({ fullName: 'Ann Secret' }), await t.newUser({ fullName: 'Bob Secret' })];
  await setSkill(ann, 4);
  await setSkill(bob, 2);
  for (const u of [ann, bob]) await ok(t.as.manager.post(`${p.url}/members`, { userId: u.me.id, roleId: t.roles.member }));
  const task = await p.newTask({ title: 'Build page', description: '<p>With&nbsp;React</p>' });
  await confirm(p, task);
  const url = `${p.url}/tasks/${task.id}`;
  return { p, ann, bob, task, url, recommend: () => t.as.manager.post(`${url}/ai/recommend`) };
};
const pick = (id, score, reason = 'Fits') => ({ id, score, reason, risk: '' });

test('task skills: confirm, stale after an edit, and protected against stale saves', async () => {
  const { p, task, url, recommend } = await setup();
  const state = await ok(t.as.viewer.me && t.as.manager.get(`${url}/skills`));
  assert.deepEqual([state.confirmed, state.stale, state.skills[0].name], [true, false, 'React']);
  await fails(t.as.manager.put(`${url}/skills`, { contentVersion: state.contentVersion, revision: 0, skills: [] }), 409);
  await fails(t.as.manager.put(`${url}/skills`, { contentVersion: state.contentVersion, revision: state.revision, skills: [{ skillId: UNKNOWN_ID, level: 1 }] }), 400);
  await ok(t.as.manager.patch(url, { title: 'Something else' }));
  assert.equal((await ok(t.as.manager.get(`${url}/skills`))).stale, true);
  await fails(recommend(), 400, 'AI_SKILLS_REQUIRED');
  await confirm(p, task, []);
  await fails(recommend(), 400, 'AI_SKILLS_REQUIRED');
  await confirm(p, task);
  assert.ok((await recommend()).status < 300);
});

test('skill suggestions for a task are cached, checked, and never saved without confirmation', async () => {
  const { url } = await setup();
  const { contentVersion } = await ok(t.as.manager.get(`${url}/skills`));
  const suggest = (body = {}) => t.as.manager.post(`${url}/skills/suggest`, { contentVersion, ...body });
  t.ai.reply('task-skills/extract', { skills: [{ skillId: react.id, level: 5 }] });
  assert.equal((await ok(suggest())).cached, false);
  assert.equal((await ok(suggest())).cached, true);
  assert.equal((await ok(suggest({ force: true }))).cached, false);
  assert.equal(t.ai.calls.length, 2);
  assert.equal((await ok(t.as.manager.get(`${url}/skills`))).skills[0].level, 4, 'the confirmed level is untouched');
  await fails(suggest({ contentVersion: 'a'.repeat(64) }), 409);
  for (const [reply, status] of [[{ skills: [{ skillId: UNKNOWN_ID, level: 3 }] }, 502], [{}, 502], [t.ai.fail(429), 429], [t.ai.fail(504), 504], [t.ai.fail(500), 503], [{ destroy: true }, 503]]) {
    t.ai.reply('task-skills/extract', reply);
    const result = await fails(suggest({ force: true }), status);
    assert.ok(!JSON.stringify(result.json).includes('upstream secret'));
  }
});

test('assignee suggestion: the AI ranks, names stay private, the numbers come from the system', async () => {
  const { ann, bob, url, recommend } = await setup();
  let sent;
  t.ai.reply('recommend-assignee', (body) => {
    sent = body;
    const weak = body.candidates.find((c) => c.skillFit < 1).id;
    const strong = body.candidates.find((c) => c.skillFit === 1).id;
    return { picks: [pick(weak, 90, 'Knows this page'), pick(strong, 70)] };
  });
  const result = await ok(recommend());
  assert.equal(result.algorithmVersion, 'ai-v1');
  assert.deepEqual(result.topCandidates.map((c) => c.userId), [bob.me.id, ann.me.id]);
  assert.equal(result.reasonText, 'Knows this page');
  const text = JSON.stringify(sent);
  for (const hidden of ['Secret', ann.me.email, ann.me.id, bob.me.username]) assert.ok(!text.includes(hidden), `${hidden} was sent to the model`);
  assert.equal(sent.task.description, 'With React');
  assert.equal((await ok(t.as.manager.get(`${url}/ai/recommendations/latest`))).recommendationId, result.recommendationId);
});

test('assignee suggestion falls back to the scoring rule for every AI failure or unusable answer', async () => {
  const { ann, bob, recommend } = await setup();
  const replies = [t.ai.fail(429), t.ai.fail(500), { destroy: true }, {}, { picks: [] }, { picks: [pick('M1', 90)] }, { picks: [pick('M1', 90), pick('M1', 80)] },
    { picks: [pick('M1', 90), pick('M9', 80)] }, { picks: [pick('M1', 50), pick('M2', 80)] }, { picks: [pick('M1', 101), pick('M2', 80)] }, { picks: [pick('M1', 90, ' '), pick('M2', 80)] }];
  for (const reply of replies) {
    t.ai.reply('recommend-assignee', reply);
    const result = await ok(recommend());
    assert.equal(result.algorithmVersion, 'catalog-v2', JSON.stringify(reply));
    assert.deepEqual(result.topCandidates.slice(0, 2).map((c) => c.userId), [ann.me.id, bob.me.id]);
  }
});

test('people without a matching skill or without hours are not sent to the AI', async () => {
  const { ann, recommend } = await setup();
  await setSkill(ann, 4, 0);
  t.ai.reply('recommend-assignee', (body) => { assert.equal(body.candidates.length, 1); return { picks: [pick('M1', 80)] }; });
  assert.equal((await ok(recommend())).algorithmVersion, 'ai-v1');
});

test('accepting a suggestion assigns once, notifies, and refuses anything out of date', async () => {
  const { ann, bob, url, recommend } = await setup();
  const first = await ok(recommend());
  const assign = (body) => t.as.manager.post(`${url}/ai/assign`, { recommendationId: first.recommendationId, userId: ann.me.id, expectedTaskUpdatedAt: first.taskUpdatedAt, ...body });
  await fails(assign({ userId: t.as.sysadmin.me.id }), 409);
  await fails(assign({ recommendationId: UNKNOWN_ID }), 409);
  await fails(assign({ expectedTaskUpdatedAt: 'x' }), 400);
  assert.equal((await ok(assign())).alreadyApplied, false);
  assert.equal((await ok(assign())).alreadyApplied, true); // a double click
  const { items } = await ok(ann.get('/notifications'));
  assert.equal(items.filter((n) => n.type === 'task_assigned').length, 1);
  await fails(assign({ userId: bob.me.id }), 409);
  const second = await ok(recommend());
  await ok(t.as.manager.patch(url, { dueDate: day(9) }));
  await fails(assign({ recommendationId: second.recommendationId, expectedTaskUpdatedAt: second.taskUpdatedAt, userId: bob.me.id }), 409);
});

test('accepting a suggestion that overloads someone needs confirmation', async () => {
  const { p, ann, task, url, recommend } = await setup();
  const week = { startDate: day(monday()), dueDate: day(monday() + 4), estimatedHours: 35 };
  await p.newTask({ ...week, assigneeUserId: ann.me.id });
  await ok(t.as.manager.patch(url, week));
  const result = await ok(recommend());
  const assign = (body) => t.as.manager.post(`${url}/ai/assign`, { recommendationId: result.recommendationId, userId: ann.me.id, expectedTaskUpdatedAt: result.taskUpdatedAt, ...body });
  await fails(assign(), 409, 'CAPACITY_OVERLOAD');
  await ok(assign({ allowOverload: true }));
  assert.equal((await ok(t.as.manager.get(url))).assignee.id, ann.me.id);
  assert.ok(task.id);
});

const planFor = (body) => ({
  assignments: body.tasks.map((x) => ({ taskId: x.id, userId: body.members.find((m) => m.skills.length)?.id ?? null, reason: 'ok', skillFit: 1, warnings: [] })),
  summary: 'Plan', memberLoads: [], trace: [], completedByAgent: true, steps: 3, model: 'fake',
});

test('sprint plan: open unassigned tasks by default, nothing is assigned by the agent itself', async () => {
  const { p, ann, task, url } = await setup();
  await p.newTask({ statusId: p.done.status.id });
  await p.newTask({ assigneeUserId: ann.me.id });
  let sent;
  t.ai.reply('sprint-plan', (body) => { sent = body; return planFor(body); });
  const plan = await ok(t.as.manager.post(`${p.url}/ai/sprint-plan`, {}));
  assert.deepEqual(sent.tasks.map((x) => x.id), [task.id]);
  assert.ok(plan.assignments[0].fullName);
  assert.equal((await ok(t.as.manager.get(url))).assignee, null);
  const run = (body) => t.as.manager.post(`${p.url}/ai/sprint-plan`, body);
  await fails(run({ taskIds: ['x'] }), 400);
  await fails(run({ taskIds: Array.from({ length: 21 }, () => UNKNOWN_ID) }), 400);
  await fails(run({ taskIds: [UNKNOWN_ID] }), 400, 'SPRINT_AGENT_NO_TASKS');
});

test('sprint plan: invalid plans and AI failures become clear errors, and the next run still works', async () => {
  const { p } = await setup();
  const run = () => t.as.manager.post(`${p.url}/ai/sprint-plan`, {});
  const broken = (change) => (body) => { const plan = planFor(body); change(plan.assignments, body); return plan; };
  for (const [reply, status, error] of [
    [broken((a) => a.pop()), 502, 'SPRINT_AGENT_INVALID_RESULT'], [broken((a) => { a[0].userId = UNKNOWN_ID; }), 502, 'SPRINT_AGENT_INVALID_RESULT'], [broken((a) => { a[0].taskId = UNKNOWN_ID; }), 502, 'SPRINT_AGENT_INVALID_RESULT'],
    [t.ai.fail(429), 429, 'SPRINT_AGENT_BUSY'], [t.ai.fail(504), 504, 'SPRINT_AGENT_TIMEOUT'], [t.ai.fail(500), 503, 'SPRINT_AGENT_UNAVAILABLE'], [{ destroy: true }, 503, 'SPRINT_AGENT_UNAVAILABLE'],
  ]) { t.ai.reply('sprint-plan', reply); await fails(run(), status, error); }
  let release;
  t.ai.reply('sprint-plan', (body) => new Promise((resolve) => { release = () => resolve(planFor(body)); }));
  const slow = run();
  while (!release) await new Promise((r) => setTimeout(r, 10));
  await fails(run(), 429, 'SPRINT_AGENT_BUSY');
  release();
  await ok(slow);
});

test('sprint plan stream: steps, then exactly one result or error', async () => {
  const { p } = await setup();
  const stream = async (lines) => {
    t.ai.reply('sprint-plan/stream', typeof lines === 'function' ? (body) => ({ lines: lines(body) }) : lines);
    const result = await t.as.manager.post(`${p.url}/ai/sprint-plan/stream`, {});
    return result.buffer.toString('utf8').trim().split('\n').map((line) => JSON.parse(line));
  };
  const good = await stream((body) => [{ type: 'thinking', data: 'Đang xem' }, { type: 'step', data: {} }, { type: 'result', data: planFor(body) }, { type: 'result', data: planFor(body) }]);
  assert.deepEqual(good.map((e) => e.type), ['thinking', 'step', 'result']);
  assert.equal(good[0].data, 'Đang xem');
  assert.deepEqual((await stream(() => [{ type: 'error', status: 429, detail: 'secret' }])).map((e) => e.error), ['SPRINT_AGENT_BUSY']);
  assert.equal((await stream(() => ['not json'])).at(-1).error, 'SPRINT_AGENT_INVALID_RESULT');
  assert.equal((await stream(t.ai.fail(500))).at(-1).error, 'SPRINT_AGENT_UNAVAILABLE');
  assert.equal((await stream(() => [{ type: 'step', data: {} }])).at(-1).type, 'error', 'a stream that just stops must not look finished');
});

test('project draft: validated input and output, nothing is created', async () => {
  const draft = (body) => t.as.member.post('/projects/ai/draft', { name: 'Shop', idea: 'Sell shoes', ...body });
  const good = { objective: 'O', scope: 'S', tasks: [{ title: 'T', category: 'C' }] };
  t.ai.reply('project-draft', good);
  assert.deepEqual(await ok(draft()), good);
  for (const bad of [{ name: ' ' }, { idea: '' }, { startDate: '2026-02-30' }, { startDate: day(2), endDate: day(1) }]) await fails(draft(bad), 400);
  for (const [reply, status] of [[{}, 502], [{ ...good, tasks: [] }, 502], [t.ai.fail(429), 429], [t.ai.fail(503), 503], [t.ai.fail(504), 504], [{ destroy: true }, 502]]) { t.ai.reply('project-draft', reply); await fails(draft(), status); }
});

test('summary and risk: open to viewers, checked, and failures are reported as errors', async () => {
  const p = await t.newProject();
  const task = await p.newTask({ assigneeUserId: t.as.member.me.id, dueDate: day(-2) });
  await ok(t.as.member.post(`${p.url}/tasks/${task.id}/comments`, { content: 'blocked' }));
  const cases = [
    ['project-summary', `${p.url}/ai/summary`, { overallSummary: 'S', projectHealth: 'good', topRisks: [], recommendedActions: [] }],
    ['project-risk-summary', `${p.url}/ai/risk-summary`, { projectRiskLevel: 'low', topRisks: [], overloadedMembers: [], tasksNeedingAttention: [], recommendedActions: [] }],
    ['task-risk', `${p.url}/ai/tasks/${task.id}/risk`, { taskRiskLevel: 'low', reasons: [], blockerSummary: '', shouldEscalatePriority: false, suggestedNextAction: '' }],
  ];
  for (const [path, url, reply] of cases) {
    t.ai.reply(path, reply);
    assert.deepEqual(await ok(t.as.viewer.get(url)), reply);
    for (const bad of [{}, t.ai.fail(429), { destroy: true }]) {
      t.ai.reply(path, bad);
      const result = await t.as.viewer.get(url);
      assert.ok(result.status >= 429 && result.error.startsWith('AI_'), `${path} ${result.status}`);
    }
  }
  const sent = t.ai.calls.find((c) => c.path.endsWith('/project-summary')).body;
  assert.equal(sent.dueSummary.overdueTasks, 1);
});

test('dashboard numbers match the tasks', async () => {
  const p = await t.newProject();
  await p.newTask({ dueDate: day(-1) });
  await p.newTask({ dueDate: day(0) });
  await p.newTask({ dueDate: day(6) });
  await p.newTask({ dueDate: day(-1), statusId: p.done.status.id });
  await ok(t.as.manager.delete(`${p.url}/tasks/${(await p.newTask()).id}`));
  const d = await ok(t.as.viewer.get(`${p.url}/dashboard`));
  assert.equal(d.taskSummary.totalTasks, 4);
  assert.deepEqual(d.taskSummary.byStatus.map((s) => s.count), [3, 0, 1]);
  assert.deepEqual(d.dueSummary, { overdueTasks: 1, dueToday: 1, dueThisWeek: 2 });
  assert.equal(d.prioritySummary.reduce((n, x) => n + x.count, 0), 4);
});
