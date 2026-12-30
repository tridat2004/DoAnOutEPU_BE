const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, until, PASSWORD, EMAIL, UNKNOWN_ID } = require('./harness.cjs');

let t;
before(async () => { t = await startApp(); });
after(() => t?.close());
const NEW = 'Changed123!';

test('health and API docs settings: health is public, everything else needs a session', async () => {
  assert.equal((await t.as.nobody.get('/health')).status, 200);
  await fails(t.as.nobody.get('/auth/me'), 401, 'ACCESS_TOKEN_MISSING');
});

test('login accepts any letter case and never returns the password hash', async () => {
  const client = new t.ApiClient(t.base);
  const result = await client.post('/auth/login', { email: EMAIL.member.toUpperCase(), password: PASSWORD });
  assert.equal(result.data.email, EMAIL.member);
  assert.ok(!JSON.stringify(result.json).toLowerCase().includes('hash'));
  for (const line of result.headers.getSetCookie()) assert.match(line, /HttpOnly/i);
  const me = await ok(client.get('/auth/me'));
  assert.deepEqual(me.projectAccess[0].permissions, ['project.view', 'task.comment', 'task.create', 'task.delete', 'task.update', 'task.view']);
});

test('login rejects bad input, unknown accounts and wrong passwords the same way', async () => {
  const { nobody } = t.as;
  for (const body of [{}, { email: 'x', password: PASSWORD }, { email: EMAIL.member }, { email: EMAIL.member, password: 123456 }, { email: EMAIL.member, password: PASSWORD, extra: 1 }, '{bad json'])
    await fails(nobody.post('/auth/login', body), 400);
  await fails(nobody.post('/auth/login', { email: 'ghost@example.test', password: PASSWORD }), 401, 'INVALID_CREDENTIALS');
  await fails(nobody.post('/auth/login', { email: EMAIL.member, password: 'Wrong123!' }), 401, 'INVALID_CREDENTIALS');
});

test('five wrong passwords lock the login, even with the right password, until an admin resets it', async () => {
  const user = await t.newUser();
  const login = (password) => t.as.nobody.post('/auth/login', { email: user.me.email, password });
  for (let i = 0; i < 4; i++) await fails(login('Wrong123!'), 401);
  await fails(login('Wrong123!'), 429, 'TOO_MANY_LOGIN_ATTEMPTS');
  await fails(login(PASSWORD), 429, 'TOO_MANY_LOGIN_ATTEMPTS');
  await ok(t.as.sysadmin.post(`/admin/users/${user.me.id}/reset-password`, { password: NEW }));
  await ok(login(NEW));
});

test('refresh rotates the token; replaying the old one later ends the session', async () => {
  const user = await t.newUser();
  const stolen = new t.ApiClient(t.base);
  stolen.cookies = new Map(user.cookies);
  await new Promise((r) => setTimeout(r, 1100)); // tokens carry a time in seconds
  await ok(user.post('/auth/refresh'));
  assert.notEqual(user.cookies.get('refresh_token'), stolen.cookies.get('refresh_token'));
  await ok(user.get('/auth/me'));
  await t.redis.del(await t.redis.keys('auth:refresh-used:*')); // as if the 10 seconds for other tabs had passed
  await fails(stolen.post('/auth/refresh'), 401);
  await fails(user.get('/auth/me'), 401);
});

test('tabs refreshing at the same moment all stay signed in, and the next refresh still works', async () => {
  const people = await Promise.all(Array.from({ length: 6 }, () => t.newUser()));
  await new Promise((r) => setTimeout(r, 1100)); // tokens carry a time in seconds
  await Promise.all(people.map(async (user) => {
    const old = new Map(user.cookies);
    const tabs = Array.from({ length: 4 }, () => Object.assign(new t.ApiClient(t.base), { cookies: new Map(old) }));
    await Promise.all(tabs.map((tab) => ok(tab.post('/auth/refresh'))));
    for (const tab of tabs) await ok(tab.get('/auth/me'));
    const rotated = tabs.filter((tab) => tab.cookies.get('refresh_token') !== old.get('refresh_token'));
    assert.equal(rotated.length, 1, 'only one answer may replace the refresh token the tabs share');
    await ok(rotated[0].post('/auth/refresh'));
    await ok(rotated[0].get('/auth/me'));
  }));
});

test('refresh rejects a missing, broken or wrong type of token', async () => {
  const client = new t.ApiClient(t.base);
  await fails(client.post('/auth/refresh'), 401);
  client.cookies.set('refresh_token', 'broken');
  await fails(client.post('/auth/refresh'), 401);
  const user = await t.newUser();
  client.cookies.set('refresh_token', user.cookies.get('access_token'));
  await fails(client.post('/auth/refresh'), 401);
  client.cookies.clear();
  client.cookies.set('access_token', user.cookies.get('refresh_token'));
  await fails(client.get('/auth/me'), 401);
});

test('logout ends the session on the server, and can be repeated', async () => {
  const user = await t.newUser();
  const copy = new t.ApiClient(t.base);
  copy.cookies = new Map(user.cookies);
  await ok(user.post('/auth/logout'));
  assert.equal(user.cookies.size, 0);
  await fails(copy.get('/auth/me'), 401);
  await ok(user.post('/auth/logout'));
});

test('changing the password signs out other devices and keeps this one', async () => {
  const user = await t.newUser();
  const other = await t.signIn(user.me.email);
  const change = (currentPassword, newPassword) => user.post('/auth/change-password', { currentPassword, newPassword });
  await fails(change('Wrong123!', NEW), 400, 'CURRENT_PASSWORD_INCORRECT');
  await fails(change(PASSWORD, PASSWORD), 400);
  for (const weak of ['short1!', 'alllower123!', 'ALLUPPER123!', 'NoNumber!!', 'NoSymbol123', `Aa1!${'x'.repeat(70)}`]) await fails(change(PASSWORD, weak), 400);
  await ok(change(PASSWORD, NEW));
  await ok(user.get('/auth/me'));
  await fails(other.get('/auth/me'), 401);
  await fails(t.as.nobody.post('/auth/login', { email: user.me.email, password: PASSWORD }), 401);
  await t.signIn(user.me.email, NEW);
});

test('forgotten password: one-time link, same answer for unknown emails, three mails at most', async () => {
  const user = await t.newUser();
  const ask = (email) => t.as.nobody.post('/auth/forgot-password', { email });
  const known = await ask(user.me.email.toUpperCase());
  const unknown = await ask('ghost@example.test');
  assert.deepEqual(known.json, unknown.json);
  await fails(ask('not-an-email'), 400);
  const mailsTo = () => t.smtp.mails.filter((m) => m.to === user.me.email);
  const token = () => /token=([a-f0-9]{64})/.exec(mailsTo().at(-1).text)[1];
  await until(() => mailsTo().length === 1, 'the first mail');
  const first = token();
  await ask(user.me.email);
  await until(() => mailsTo().length === 2, 'the second mail');
  const reset = (value, newPassword = NEW) => t.as.nobody.post('/auth/reset-password', { token: value, newPassword });
  await fails(reset(first), 400, 'PASSWORD_RESET_INVALID'); // a newer link replaces the old one
  await fails(reset('a'.repeat(64)), 400, 'PASSWORD_RESET_INVALID');
  await fails(reset('nope'), 400);
  await fails(reset(token(), 'weak'), 400);
  await ok(reset(token()));
  await fails(reset(token()), 400, 'PASSWORD_RESET_INVALID');
  await fails(user.get('/auth/me'), 401);
  await t.signIn(user.me.email, NEW);
  await ask(user.me.email);
  await until(() => mailsTo().length === 3, 'the third mail');
  await ask(user.me.email);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(mailsTo().length, 3);
  assert.equal(t.smtp.mails.filter((m) => m.to.startsWith('ghost')).length, 0);
});

test('admin creates accounts; duplicates and bad fields are rejected', async () => {
  const { sysadmin } = t.as;
  const name = t.unique('acc').toLowerCase();
  const base = { email: `${name}@example.test`, userName: name, fullName: 'Account', password: PASSWORD };
  const create = (fields) => sysadmin.post('/admin/users', { ...base, ...fields });
  const user = await ok(create());
  assert.equal(user.systemRole, 'USER');
  assert.ok(!('passwordHash' in user));
  await fails(create({ userName: `${name}2` }), 409, 'EMAIL_ALREADY_EXISTS');
  await fails(create({ email: `${name}2@example.test` }), 409, 'USERNAME_ALREADY_EXISTS');
  const other = { email: `${name}3@example.test`, userName: `${name}3` };
  for (const bad of [{ email: 'x' }, { userName: 'a b' }, { userName: 'ab' }, { fullName: '   ' }, { fullName: 'x'.repeat(151) }, { password: 'weak' }, { password: `Aa1!${'x'.repeat(70)}` }, { systemRole: 'ROOT' }, { isActive: false }])
    await fails(create({ ...other, ...bad }), 400);
  assert.equal((await ok(create({ ...other, systemRole: 'ADMIN' }))).systemRole, 'ADMIN');
});

test('admin edits, locks and unlocks accounts; locking ends every session', async () => {
  const { sysadmin } = t.as;
  const user = await t.newUser();
  const url = `/admin/users/${user.me.id}`;
  assert.equal((await ok(sysadmin.patch(url, { fullName: ' New Name ' }))).fullName, 'New Name');
  for (const bad of [{}, { fullName: ' ' }, { fullName: null }, { email: null }, { userName: null }]) await fails(sysadmin.patch(url, bad), 400);
  await fails(sysadmin.patch(url, { email: EMAIL.member }), 409);
  await fails(sysadmin.patch(`/admin/users/${UNKNOWN_ID}`, { fullName: 'A' }), 404);
  await fails(sysadmin.patch('/admin/users/not-a-uuid', { fullName: 'A' }), 400);
  await ok(sysadmin.patch(`${url}/status`, { isActive: false }));
  await fails(user.get('/auth/me'), 401);
  await fails(t.as.nobody.post('/auth/login', { email: user.me.email, password: PASSWORD }), 403, 'ACCOUNT_DISABLED');
  await fails(t.as.nobody.post('/auth/login', { email: user.me.email, password: 'Wrong123!' }), 401, 'INVALID_CREDENTIALS');
  await ok(sysadmin.patch(`${url}/status`, { isActive: true }));
  await t.signIn(user.me.email);
  await fails(sysadmin.patch(`${url}/status`, { isActive: 'no' }), 400);
  await fails(sysadmin.post(`${url}/reset-password`, { password: `Aa1!${'x'.repeat(70)}` }), 400);
});

test('admins cannot lock or demote themselves', async () => {
  const { sysadmin } = t.as;
  await fails(sysadmin.patch(`/admin/users/${sysadmin.me.id}/status`, { isActive: false }), 403);
  await fails(sysadmin.patch(`/admin/users/${sysadmin.me.id}/system-role`, { systemRole: 'USER' }), 403);
  const user = await t.newUser();
  await fails(user.get('/admin/users'), 403);
  await ok(sysadmin.patch(`/admin/users/${user.me.id}/system-role`, { systemRole: 'ADMIN' }));
  await ok(user.get('/admin/users')); // takes effect without signing in again
  await ok(sysadmin.patch(`/admin/users/${user.me.id}/system-role`, { systemRole: 'USER' }));
  await fails(user.get('/admin/users'), 403);
});

test('user lists: search is literal, pages are bounded, locked accounts only show when asked', async () => {
  const { sysadmin, member } = t.as;
  const user = await t.newUser({ fullName: '100% Real_Name' });
  const find = async (keyword) => (await ok(sysadmin.get(`/admin/users?keyword=${encodeURIComponent(keyword)}`))).map((u) => u.id);
  assert.deepEqual(await find('100% real_'), [user.me.id]);
  assert.deepEqual(await find('%'), [user.me.id]);
  await ok(sysadmin.patch(`/admin/users/${user.me.id}/status`, { isActive: false }));
  assert.deepEqual(await find('100%'), []);
  assert.equal((await ok(sysadmin.get('/admin/users?onlyActive=false&keyword=100%25'))).length, 1);
  assert.ok(!('systemRole' in (await ok(member.get('/users')))[0]));
  const page = await sysadmin.get('/admin/users?limit=2&page=2');
  assert.equal(page.data.length, 2);
  assert.equal(page.meta.page, 2);
  for (const bad of ['limit=0', 'limit=101', 'page=0', 'page=x', 'excludeProjectId=x']) await fails(sysadmin.get(`/admin/users?${bad}`), 400);
});

test('two admins removing each other at once always leave one active admin', async () => {
  const { sysadmin } = t.as;
  for (const [path, body, undo] of [['system-role', { systemRole: 'USER' }, { systemRole: 'ADMIN' }], ['status', { isActive: false }, { isActive: true }]]) {
    const other = await t.newUser();
    await ok(sysadmin.patch(`/admin/users/${other.me.id}/system-role`, { systemRole: 'ADMIN' }));
    // Other tests may have made admins; only these two may count.
    const parked = (await t.db.query("UPDATE users SET is_active=false WHERE system_role='ADMIN' AND is_active AND id<>ALL($1::uuid[]) RETURNING id", [[sysadmin.me.id, other.me.id]]))[0];
    const [a, b] = await Promise.all([
      other.patch(`/admin/users/${sysadmin.me.id}/${path}`, body),
      sysadmin.patch(`/admin/users/${other.me.id}/${path}`, body),
    ]);
    const left = await t.db.query("SELECT id FROM users WHERE system_role='ADMIN' AND is_active");
    // The loser is refused as the last admin, or because it already lost its rights.
    assert.equal(left.length, 1, `${path}: ${a.status} ${b.status}`);
    assert.equal([a, b].filter((r) => r.status < 300).length, 1);
    assert.ok([a, b].every((r) => r.status < 500));
    await t.db.query("UPDATE users SET system_role='ADMIN', is_active=true WHERE id=$1", [sysadmin.me.id]);
    await t.db.query("UPDATE users SET system_role='USER', is_active=true WHERE id=$1", [other.me.id]);
    await t.db.query('UPDATE users SET is_active=true WHERE id=ANY($1::uuid[])', [parked.map((r) => r.id)]);
    await t.signIn(sysadmin.me.email).then((again) => { t.as.sysadmin = again; });
  }
});

test('the same account created several times at once is made once; the rest are told it exists', async () => {
  const name = t.unique('dup').toLowerCase();
  const create = (fields) => t.as.sysadmin.post('/admin/users', { email: `${name}@example.test`, userName: name, fullName: 'Dup', password: PASSWORD, ...fields });
  const codes = (rs) => [rs.filter((r) => r.status === 201).length, [...new Set(rs.filter((r) => r.status !== 201).map((r) => `${r.status} ${r.error}`))]];
  assert.deepEqual(codes(await Promise.all(Array.from({ length: 5 }, (_, i) => create({ userName: `${name}${i}` })))), [1, ['409 EMAIL_ALREADY_EXISTS']]);
  assert.deepEqual(codes(await Promise.all(Array.from({ length: 5 }, (_, i) => create({ email: `${name}${i}@example.test`, userName: `${name}x` })))), [1, ['409 USERNAME_ALREADY_EXISTS']]);
});
