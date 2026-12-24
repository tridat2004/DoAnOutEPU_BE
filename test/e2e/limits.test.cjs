const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, UNKNOWN_ID, PASSWORD, EMAIL } = require('./harness.cjs');

let t;
before(async () => { t = await startApp(); });
after(async () => { await t?.close(); });
const clear = async () => { for await (const keys of t.redis.scanIterator({ MATCH: '*' })) for (const key of keys) if (/^(rate:|auth:login-attempt)/.test(key)) await t.redis.del(key); };
const defaults = { RATE_LIMIT_PER_MINUTE: process.env.RATE_LIMIT_PER_MINUTE, AI_RATE_LIMIT_PER_MINUTE: process.env.AI_RATE_LIMIT_PER_MINUTE };
beforeEach(async () => { Object.assign(process.env, { RATE_LIMIT_PER_MINUTE: '100000', AI_RATE_LIMIT_PER_MINUTE: '100000' }); await clear(); });
afterEach(async () => { Object.assign(process.env, defaults); await clear(); });

test('the whole API is limited by address and opens again when the window ends', async () => {
  process.env.RATE_LIMIT_PER_MINUTE = '5';
  for (let i = 0; i < 5; i++) await ok(t.as.member.get('/auth/me'));
  const refused = await fails(t.as.manager.get('/auth/me'), 429, 'TOO_MANY_REQUESTS');
  assert.equal(refused.headers.get('retry-after'), '60');
  const [key] = await t.redis.keys('rate:ip:*');
  const ttl = await t.redis.ttl(key);
  assert.ok(ttl > 0 && ttl <= 60, `ttl ${ttl}`);
  await t.redis.del(key);
  await ok(t.as.member.get('/auth/me'));
});

test('every AI route shares one allowance per user; other routes and other people are not affected', async () => {
  const p = await t.newProject();
  const task = await p.newTask();
  const { padmin, manager } = t.as;
  const ai = `${p.url}/ai`;
  const routes = [
    ['POST', `${p.url}/tasks/${task.id}/ai/recommend`],
    ['GET', `${ai}/summary`], ['GET', `${ai}/risk-summary`], ['GET', `${ai}/tasks/${task.id}/risk`],
    ['POST', `${ai}/sprint-plan`], ['POST', `${ai}/sprint-plan/stream`],
    ['POST', '/projects/ai/draft'], ['POST', `${p.url}/tasks/${task.id}/skills/suggest`],
    ['POST', '/users/me/skills/import'], ['POST', '/users/me/skills/import-file'],
    ['POST', `${p.url}/member-skills/import`], ['POST', `${p.url}/member-skills/import-file`],
  ];
  process.env.AI_RATE_LIMIT_PER_MINUTE = '1';
  const first = await padmin.post('/users/me/skills/import', {});
  assert.equal(first.status, 400);
  t.ai.reset();
  for (const [method, path] of routes) await fails(padmin.request(method, path, method === 'POST' ? {} : undefined), 429, 'TOO_MANY_AI_REQUESTS');
  assert.equal(t.ai.calls.length, 0);
  await ok(padmin.get(p.url));
  assert.notEqual((await manager.post('/users/me/skills/import', {})).status, 429);
});

test('a refused person does not use up the AI allowance', async () => {
  const p = await t.newProject();
  process.env.AI_RATE_LIMIT_PER_MINUTE = '1';
  for (let i = 0; i < 3; i++) await fails(t.as.viewer.post(`${p.url}/tasks/${UNKNOWN_ID}/ai/recommend`), 403);
});

test('one address cannot try many accounts', async () => {
  const guest = new t.ApiClient(t.base);
  await ok(guest.post('/auth/login', { email: EMAIL.member, password: PASSWORD })); // successes are not counted
  for (let i = 0; i < 30; i++) await fails(guest.post('/auth/login', { email: `guess${i}@example.test`, password: 'Wrong123!' }), 401);
  await fails(guest.post('/auth/login', { email: EMAIL.member, password: PASSWORD }), 429, 'TOO_MANY_LOGIN_ATTEMPTS');
});

test('security headers are sent and the AI service gets the shared key', async () => {
  const response = await t.as.member.get('/auth/me');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  t.ai.reset();
  await t.as.member.post('/users/me/skills/import', { text: 'Five years of React and TypeScript work in a shop' });
  await t.as.member.post('/projects/ai/draft', { name: 'Shop', idea: 'Sell shoes online to customers' });
  assert.deepEqual(t.ai.calls.map((call) => call.key), ['e2e-ai-key', 'e2e-ai-key']);
});
