const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startApp, ok, fails, day, PASSWORD, UNKNOWN_ID } = require('./harness.cjs');

let t, catalog;
before(async () => { t = await startApp(); catalog = await ok(t.as.member.get('/skills')); });
beforeEach(() => { t.ai.reset(); t.smtp.state.reject = false; });
after(() => t?.close());
const skill = (name) => catalog.find((s) => s.name === name) ?? assert.fail(`${name} is not in the catalog`);
const profileOf = (client) => ok(client.get('/users/me/profile'));
const save = async (client, skills, fields = {}) => {
  const { fullName, bio, availabilityHours, version } = await profileOf(client);
  return client.patch('/users/me/profile', { fullName, bio, availabilityHours, version, skills, ...fields });
};
const choice = (name, level) => ({ skillId: skill(name).id, level });
const tokenFor = (email) => /token=([a-f0-9]{64})/.exec(t.smtp.mails.filter((m) => m.to === email).at(-1).text)[1];
const file = (name, content = 'x') => { const f = new FormData(); f.append('file', new Blob([content]), name); return f; };

test('profile: defaults, saving, limits, and no silent overwrite between two tabs', async () => {
  const user = await t.newUser();
  const start = await profileOf(user);
  assert.deepEqual([start.availabilityHours, start.version, start.skills], [40, 0, []]);
  const saved = await ok(save(user, [choice('React', 4)], { bio: 'Hi', availabilityHours: 20 }));
  assert.deepEqual([saved.version, saved.skills[0].skillName, saved.skills[0].level], [1, 'React', 4]);
  await fails(save(user, [], { version: 0 }), 409);
  for (const bad of [{ fullName: ' ' }, { bio: 'x'.repeat(2001) }, { bio: null }, { availabilityHours: -1 }, { availabilityHours: 169 }, { skills: [choice('React', 6)] }, { skills: [choice('React', 0)] }, { skills: [choice('React', 1), choice('React', 2)] }, { skills: [{ skillId: UNKNOWN_ID, level: 1 }] }, { skills: null }, { skills: [null] }])
    await fails(save(user, [], bad), 400);
  assert.equal((await profileOf(user)).skills.length, 1, 'refused saves change nothing');
});

test('skills of others: project members can read, only the person or an admin can write', async () => {
  const p = await t.newProject();
  const { member, viewer, sysadmin } = t.as;
  const url = `/users/${member.me.id}/skills`;
  await ok(member.post(url, { skillName: 'react', levelScore: 80 }));
  const [row] = await ok(viewer.get(url));
  assert.equal(row.skillName, 'React');
  await fails((await t.newUser()).get(url), 403);
  await fails(viewer.post(url, { skillName: 'React', levelScore: 20 }), 403);
  await fails(t.as.padmin.delete(`${url}/${row.id}`), 403);
  await fails(member.post(url, { skillName: 'Made up skill', levelScore: 80 }), 400);
  await fails(member.post(url, { skillName: 'React', levelScore: 101 }), 400);
  await ok(sysadmin.patch(`${url}/${row.id}`, { levelScore: 20 }));
  const [changed] = await ok(member.get(url));
  assert.equal(changed.level, 1);
  await ok(member.delete(`${url}/${changed.id}`));
  await fails(member.delete(`${url}/${UNKNOWN_ID}`), 404);
  assert.ok(p.id);
});

test('people directory: managers see everyone, members only their project mates', async () => {
  const outsider = await t.newUser({ fullName: 'Zed Outsider' });
  const find = async (client) => (await client.get('/users/directory?keyword=Zed')).data.length;
  assert.equal(await find(t.as.manager), 1);
  assert.equal(await find(t.as.member), 0);
  assert.equal(await find(outsider), 1);
  assert.equal((await t.as.member.get('/users/directory?keyword=%25')).data.length, 0);
  await fails(t.as.member.get('/users/directory?limit=51'), 400);
});

test('CV import: matches, new skills with evidence, and junk from the model is dropped', async () => {
  const text = 'Five years of React and Brainfuck in production.';
  t.ai.reply('skills-extract', {
    skills: [{ skillId: skill('React').id, level: 4, evidence: 'Five years of React' }],
    newSkills: [{ name: 'Brainfuck', category: 'backend', level: 3, evidence: 'Brainfuck in production' }, { name: 'Teamwork', level: 3 }, { name: 'react', level: 3 }, { name: 'X'.repeat(80), level: 3 }, { name: 'Zig', level: 9 }, null],
  });
  const result = await ok(t.as.member.post('/users/me/skills/import', { text }));
  assert.equal(result.skills[0].evidence, 'Five years of React');
  assert.deepEqual(result.newSkills.map((s) => [s.name, s.category]), [['Brainfuck', 'Backend']]);
  assert.equal(t.ai.calls[0].body.text, text);
  for (const bad of [{ text: 'short' }, { text: 'x'.repeat(12001) }, {}]) await fails(t.as.member.post('/users/me/skills/import', bad), 400);
});

test('CV import: every way the AI can fail gives a clear, safe message', async () => {
  const run = () => t.as.member.post('/users/me/skills/import', { text: 'A long enough CV text here.' });
  const cases = [
    [t.ai.fail(429), 429, 'SKILL_IMPORT_BUSY'], [t.ai.fail(504), 504, 'SKILL_IMPORT_TIMEOUT'], [t.ai.fail(502), 502, 'SKILL_IMPORT_INVALID_RESULT'],
    [t.ai.fail(500), 503, 'SKILL_IMPORT_UNAVAILABLE'], [t.ai.fail(422), 400, 'SKILL_IMPORT_UNREADABLE_CV'], [{ destroy: true }, 503, 'SKILL_IMPORT_UNAVAILABLE'],
    [{}, 502, 'SKILL_IMPORT_INVALID_RESULT'], [{ skills: [{ skillId: UNKNOWN_ID, level: 3 }] }, 502, 'SKILL_IMPORT_INVALID_RESULT'], [{ skills: [{ skillId: skill('React').id, level: 9 }] }, 502, 'SKILL_IMPORT_INVALID_RESULT'],
  ];
  for (const [reply, status, error] of cases) {
    t.ai.reply('skills-extract', reply);
    const result = await fails(run(), status, error);
    assert.ok(!JSON.stringify(result.json).includes('upstream secret'));
  }
});

test('CV files: type and size are checked before anything is sent', async () => {
  t.ai.reply('skills-extract-file', { skills: [], newSkills: [] });
  const url = '/users/me/skills/import-file';
  await ok(t.as.member.post(url, file('cv.PDF', '%PDF')));
  assert.equal(Buffer.from(t.ai.calls[0].body.content, 'base64').toString(), '%PDF');
  await fails(t.as.member.post(url, file('cv.exe')), 400, 'SKILL_IMPORT_INVALID_FILE');
  await fails(t.as.member.post(url, new FormData()), 400, 'SKILL_IMPORT_INVALID_FILE');
  await fails(t.as.member.post(url, file('cv.pdf', Buffer.alloc(5 * 1024 * 1024 + 1))), 413);
  assert.equal(t.ai.calls.length, 1);
});

test('new skills wait for review; admins approve, rename, merge and delete', async () => {
  const { member, sysadmin } = t.as;
  const add = (names) => member.post('/skills/from-import', { skills: names.map((name) => ({ name, category: 'Other' })) });
  const { skills } = await ok(add(['Elm Lang', 'elm  lang', 'REACT']));
  assert.deepEqual(skills.map((s) => [s.name, s.created]).sort(), [['Elm Lang', true], ['React', false]]);
  await fails(add(['communication']), 400, 'SKILL_INVALID_NAME');
  await fails(add(['<b>']), 400, 'SKILL_INVALID_NAME');
  const elm = skills.find((s) => s.created).skillId;
  const pending = async () => (await ok(sysadmin.get('/admin/skills?limit=100'))).map((s) => s.id);
  assert.ok((await pending()).includes(elm));
  const patch = (body, id = elm) => sysadmin.patch(`/admin/skills/${id}`, body);
  await fails(patch({ name: 'React' }), 409, 'SKILL_NAME_TAKEN');
  await fails(patch({ name: null }), 400);
  await ok(patch({ status: 'approved', name: 'Elm' }));
  assert.ok(!(await pending()).includes(elm));
  assert.equal((await ok(add(['elm lang']))).skills[0].skillId, elm, 'the old name still leads to it');
  const user = await t.newUser();
  await ok(save(user, [{ skillId: elm, level: 2 }]));
  await fails(sysadmin.delete(`/admin/skills/${elm}`), 409, 'SKILL_IN_USE');
  const merge = (targetId, id = elm) => sysadmin.post(`/admin/skills/${id}/merge`, { targetId });
  await fails(merge(elm), 400, 'SKILL_MERGE_SELF');
  await fails(merge(UNKNOWN_ID), 404);
  await ok(merge(skill('React').id));
  assert.deepEqual((await profileOf(user)).skills.map((s) => s.skillName), ['React']);
  const other = await ok(sysadmin.post('/skills', { name: 'Unused Skill', category: 'Other' }));
  await ok(sysadmin.delete(`/admin/skills/${other.id}`));
  await fails(sysadmin.delete(`/admin/skills/${other.id}`), 404);
});

test('invitation: mail, preview, registration with skills, and the link works once', async () => {
  const p = await t.newProject();
  const email = `${t.unique('new').toLowerCase()}@example.test`;
  const url = `${p.url}/invitations`;
  await ok(t.as.manager.post(url, { email: email.toUpperCase(), roleId: t.roles.member, skills: [choice('React', 3)] }));
  assert.equal((await ok(t.as.manager.get(url)))[0].email, email);
  const token = tokenFor(email);
  const preview = await ok(t.as.nobody.post('/invitations/preview', { token }));
  assert.deepEqual([preview.projectName, preview.hasAccount, preview.skills[0].name], [p.name, false, 'React']);
  const username = t.unique('u').toLowerCase();
  const body = { token, fullName: 'New Person', username, password: PASSWORD, skills: [choice('React', 5)] };
  for (const bad of [{ password: 'weak' }, { username: 'a b' }, { fullName: ' ' }, { token: 'x' }]) await fails(t.as.nobody.post('/invitations/register', { ...body, ...bad }), 400);
  await fails(t.as.nobody.post('/invitations/register', { ...body, username: 'MEMBER' }), 409);
  const results = await Promise.all([1, 2].map(() => t.as.nobody.post('/invitations/register', body)));
  assert.equal(results.filter((r) => r.status < 300).length, 1);
  const user = await t.signIn(email);
  assert.equal((await ok(user.get(p.url))).myRole.code, 'member');
  assert.equal((await profileOf(user)).skills[0].level, 5);
  // Both people hear about it once, although two requests raced.
  const joined = await t.signIn(preview.email, body.password);
  assert.deepEqual((await ok(joined.get('/notifications'))).items.map((n) => [n.type, n.isRead]), [['project_member_added', false]]);
  const accepted = (await ok(t.as.manager.get('/notifications?limit=100'))).items.filter((n) => n.type === 'project_invitation_accepted' && n.relatedUrl === `${p.url}/members`);
  assert.equal(accepted.length, 1);
  assert.ok(accepted[0].message.includes(body.fullName));
  await fails(t.as.nobody.post('/invitations/preview', { token }), 404);
});

test('invitations stop working when revoked, expired, archived or when the inviter loses the right', async () => {
  const p = await t.newProject();
  const url = `${p.url}/invitations`;
  const invite = async (who = t.as.manager) => {
    const email = `${t.unique('i').toLowerCase()}@example.test`;
    const { id } = await ok(who.post(url, { email, roleId: t.roles.viewer, skills: [] }));
    return { id, token: tokenFor(email) };
  };
  const works = async ({ token }) => (await t.as.nobody.post('/invitations/preview', { token })).status < 300;
  const [revoked, expired, byManager, last] = [await invite(), await invite(), await invite(), await invite(t.as.padmin)];
  await ok(t.as.manager.delete(`${url}/${revoked.id}`));
  assert.equal(await works(revoked), false);
  await t.db.query("UPDATE project_invitations SET expires_at=now()-interval '1 second' WHERE id=$1", [expired.id]);
  assert.equal(await works(expired), false);
  assert.equal(await works(byManager), true);
  const manager = (await ok(t.as.padmin.get(`${p.url}/members`))).find((m) => m.user.id === t.as.manager.me.id);
  await ok(t.as.padmin.patch(`${p.url}/members/${manager.id}/role`, { roleId: t.roles.member }));
  assert.equal(await works(byManager), false);
  await ok(t.as.padmin.patch(`${p.url}/archive`));
  assert.equal(await works(last), false);
});

test('invitation errors: existing account, bad role, and a mail server that refuses', async () => {
  const p = await t.newProject();
  const send = (body) => t.as.manager.post(`${p.url}/invitations`, { email: 'someone@example.test', roleId: t.roles.member, skills: [], ...body });
  await fails(send({ email: t.as.member.me.email }), 409);
  await fails(send({ roleId: UNKNOWN_ID }), 400);
  await fails(send({ email: 'x' }), 400);
  t.smtp.state.reject = true;
  await fails(send({}), 503);
  assert.deepEqual(await ok(t.as.manager.get(`${p.url}/invitations`)), []);
});

test('an invited person who got an account meanwhile accepts by signing in', async () => {
  const p = await t.newProject();
  const email = `${t.unique('m').toLowerCase()}@example.test`;
  await ok(t.as.manager.post(`${p.url}/invitations`, { email, roleId: t.roles.member, skills: [] }));
  const token = tokenFor(email);
  const user = await t.newUser({ email });
  await fails(t.as.viewer.post('/invitations/accept', { token }), 403);
  await ok(user.post('/invitations/accept', { token }));
  assert.equal((await ok(user.get('/notifications'))).items.filter((n) => n.type === 'project_member_added' && n.relatedUrl === `${p.url}/members`).length, 1);
  await ok(user.get(p.url));
  await fails(user.post('/invitations/accept', { token }), 404);
});

test('member search and suggestions rank by the skills open tasks need', async () => {
  const p = await t.newProject({ startDate: day(1), endDate: day(20) });
  const [strong, weak, none] = [await t.newUser(), await t.newUser(), await t.newUser()];
  await ok(save(strong, [choice('PostgreSQL', 5)]));
  await ok(save(weak, [choice('PostgreSQL', 1)]));
  const url = `${p.url}/member-suggestions`;
  assert.deepEqual((await ok(t.as.manager.get(url))).candidates, []);
  const task = await p.newTask();
  const state = await ok(t.as.manager.get(`${p.url}/tasks/${task.id}/skills`));
  await ok(t.as.manager.put(`${p.url}/tasks/${task.id}/skills`, { contentVersion: state.contentVersion, revision: state.revision, skills: [choice('PostgreSQL', 5)] }));
  const ids = (await ok(t.as.manager.get(url))).candidates.map((c) => c.id);
  assert.ok(ids.indexOf(strong.me.id) === 0 && ids.includes(weak.me.id) && !ids.includes(none.me.id));
  const [found] = await ok(t.as.manager.get(`${p.url}/member-candidates?keyword=${strong.me.username}`));
  assert.deepEqual([found.id, found.alreadyMember], [strong.me.id, false]);
  assert.deepEqual(await ok(t.as.manager.get(`${p.url}/member-candidates?keyword=a`)), []);
});

test('one pending invitation per email and project, even when requests race; revoking or expiry allows another', async () => {
  const p = await t.newProject();
  const email = `${t.unique('once').toLowerCase()}@example.test`;
  const url = `${p.url}/invitations`;
  const send = (who = t.as.manager, to = url) => who.post(to, { email, roleId: t.roles.member, skills: [] });
  const mails = () => t.smtp.mails.filter((m) => m.to.includes(email)).length;
  const results = await Promise.all([send(), send(t.as.padmin), send(), send(t.as.padmin), send()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
  await fails(send(), 409, 'INVITATION_ALREADY_PENDING');
  assert.equal(mails(), 1);
  const [pending] = await ok(t.as.manager.get(url));
  await ok(t.as.manager.delete(`${url}/${pending.id}`));
  const { id } = await ok(send());
  await t.db.query("UPDATE project_invitations SET expires_at=now()-interval '1 second' WHERE id=$1", [id]);
  await ok(send());
  await ok(send(t.as.manager, `${(await t.newProject()).url}/invitations`)); // other projects are separate
  assert.equal(mails(), 4);
});

test('a failed mail does not block the next try', async () => {
  const p = await t.newProject();
  const send = () => t.as.manager.post(`${p.url}/invitations`, { email: `${p.id}@example.test`, roleId: t.roles.member, skills: [] });
  t.smtp.state.reject = true;
  for (let i = 0; i < 6; i++) await fails(send(), 503);
  t.smtp.state.reject = false;
  await ok(send());
});

test('invitation mails are capped per sender and per address, also in a project the sender made', async () => {
  const limit = process.env.INVITATIONS_PER_DAY;
  const user = await t.newUser();
  const own = await ok(user.post('/projects', { name: 'Own', projectKey: t.unique('OWN').toUpperCase().slice(0, 10) }));
  const url = `/projects/${own.id}/invitations`;
  const send = (email, who = user) => who.post(url, { email, roleId: t.roles.member, skills: [] });
  const name = () => `${t.unique('cap').toLowerCase()}@example.test`;
  process.env.INVITATIONS_PER_DAY = '3';
  try {
    const results = await Promise.all(Array.from({ length: 6 }, () => send(name())));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 201, 201, 429, 429, 429]);
    for (const { id } of await ok(user.get(url))) await ok(user.delete(`${url}/${id}`));
    await fails(send(name()), 429, 'INVITATION_DAILY_LIMIT'); // revoking does not give mails back
    await ok(send(name(), t.as.sysadmin)); // other people have their own allowance
    await t.db.query("UPDATE project_invitations SET created_at=now()-interval '25 hours' WHERE invited_by=$1", [user.me.id]);
    await ok(send(name()));
  } finally { process.env.INVITATIONS_PER_DAY = limit; }
  const target = name();
  for (let i = 0; i < 5; i++) await ok(user.delete(`${url}/${(await ok(send(target))).id}`));
  await fails(send(target), 429, 'INVITATION_RECIPIENT_LIMIT');
  await fails(send(target, t.as.sysadmin), 429, 'INVITATION_RECIPIENT_LIMIT');
});
