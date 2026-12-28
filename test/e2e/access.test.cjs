/** Checks every route the application really registers, so a new route cannot be forgotten. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, UNKNOWN_ID } = require('./harness.cjs');

let t, p, task, routes;
before(async () => {
  t = await startApp();
  p = await t.newProject();
  task = await p.newTask();
  const server = t.app.getHttpAdapter().getInstance();
  routes = (server.router ?? server._router).stack
    .filter((layer) => layer.route && layer.route.path.startsWith('/api/v1/'))
    .flatMap(({ route }) => Object.keys(route.methods).map((m) => ({ method: m.toUpperCase(), path: route.path.replace('/api/v1', '') })));
  assert.ok(routes.length > 90, `found ${routes.length} routes`);
});
after(() => t?.close());

const PUBLIC = new Set(['GET /health', 'POST /auth/login', 'POST /auth/refresh', 'POST /auth/logout', 'POST /auth/forgot-password', 'POST /auth/reset-password', 'POST /invitations/preview', 'POST /invitations/register']);
const key = (r) => `${r.method} ${r.path}`;
const fill = (path, taskId = task.id) => path.replace(':projectId', p.id).replace(':taskId', taskId).replace(/:\w+/g, UNKNOWN_ID);
const call = (client, r) => client.request(r.method, fill(r.path), ['GET', 'DELETE'].includes(r.method) ? undefined : {});
const inProject = (r) => r.path.startsWith('/projects/:projectId');

test('every route except the public ones needs a signed-in user', async () => {
  for (const r of routes) {
    const { status } = await call(t.as.nobody, r);
    if (PUBLIC.has(key(r))) assert.notEqual(status, 403, key(r));
    else assert.equal(status, 401, key(r));
  }
  for (const name of PUBLIC) assert.ok(routes.some((r) => key(r) === name), `${name} exists`);
});

test('every project route refuses people outside the project', async () => {
  const outsider = await t.newUser();
  for (const r of routes.filter(inProject)) assert.equal((await call(outsider, r)).status, 403, key(r));
});

test('viewers can only look, use the AI summary and leave', async () => {
  const allowed = new Set(['POST /projects/:projectId/leave']);
  const hidden = new Set(['GET /projects/:projectId/tasks/trash', 'GET /projects/:projectId/invitations', 'GET /projects/:projectId/member-candidates', 'GET /projects/:projectId/member-suggestions', 'GET /projects/:projectId/tasks/:taskId/ai/recommendations/latest']);
  for (const r of routes.filter(inProject)) {
    if (allowed.has(key(r))) continue;
    const { status } = await call(t.as.viewer, r);
    if (r.method !== 'GET' || hidden.has(key(r))) assert.equal(status, 403, key(r));
    else assert.notEqual(status, 403, key(r));
  }
});

test('members cannot manage the project, its people, its boards or AI assignment', async () => {
  const managed = /^(PATCH|DELETE) \/projects\/:projectId$|archive$|\/members|\/member-|\/invitations|\/boards|\/ai\/(recommend|recommendations|assign|sprint-plan)|(PUT|POST) .*\/tasks\/:taskId\/skills|(POST|PATCH|DELETE) \/projects\/:projectId\/labels/;
  let checked = 0;
  for (const r of routes.filter(inProject)) {
    const name = key(r);
    if (!managed.test(name) || (r.method === 'GET' && /\/(members|boards)/.test(name))) continue;
    assert.equal((await call(t.as.member, r)).status, 403, name);
    checked++;
  }
  assert.ok(checked >= 20, `checked ${checked}`);
});

test('admin routes are for system admins only, managers included', async () => {
  const adminOnly = routes.filter((r) => r.path.startsWith('/admin/') || ['GET /activity', 'POST /skills', 'POST /projects/:projectId/restore'].includes(key(r)));
  assert.ok(adminOnly.length >= 12);
  for (const r of adminOnly) assert.equal((await call(t.as.manager, r)).status, 403, key(r));
});

test('malformed ids, unknown ids and empty bodies never cause a server error', async () => {
  const skip = new Set(['POST /auth/logout', 'POST /projects/:projectId/leave', 'DELETE /projects/:projectId', 'PATCH /projects/:projectId/archive']);
  const aiDown = /\/ai\/|sprint-plan|skills\/suggest/;
  const problems = [];
  for (const r of routes) {
    if (skip.has(key(r))) continue;
    for (const [kind, id] of [['malformed', 'not-a-uuid'], ['unknown', UNKNOWN_ID]]) {
      const path = r.path.replace(/:\w+/g, id);
      if (path === r.path && kind === 'unknown') continue;
      const { status } = await t.as.sysadmin.request(r.method, path, ['GET', 'DELETE'].includes(r.method) ? undefined : {});
      if (status >= 500 && !(kind === 'unknown' && aiDown.test(r.path))) problems.push(`${key(r)} ${kind}: ${status}`);
      if (kind === 'malformed' && path !== r.path && status < 400) problems.push(`${key(r)} accepted a malformed id`);
    }
  }
  assert.deepEqual(problems, []);
});

test('ids from another project are never reachable through my own project', async () => {
  const mine = await t.newProject();
  const foreign = await p.newTask();
  const comment = await ok(t.as.padmin.post(`${p.url}/tasks/${foreign.id}/comments`, { content: 'secret' }));
  for (const r of routes.filter((x) => x.path.startsWith('/projects/:projectId/') && x.path.includes(':taskId'))) {
    const path = r.path.replace(':projectId', mine.id).replace(':taskId', foreign.id).replace(':commentId', comment.id).replace(/:\w+/g, UNKNOWN_ID);
    const body = r.path.endsWith('/move') ? { statusId: mine.todo.status.id, targetIndex: 0 } : r.path.endsWith('/status') ? { statusId: mine.todo.status.id }
      : r.path.includes('reactions') ? { emoji: 'x' } : r.path.includes('comments') ? { content: 'x' } : { title: 'x' };
    const { status, json } = await t.as.padmin.request(r.method, path, r.method === 'GET' ? undefined : body);
    assert.ok([400, 404].includes(status), `${key(r)} got ${status}`);
    assert.ok(!JSON.stringify(json).includes('secret'));
  }
  await assert.doesNotReject(ok(t.as.padmin.get(`${p.url}/tasks/${foreign.id}`)));
});
