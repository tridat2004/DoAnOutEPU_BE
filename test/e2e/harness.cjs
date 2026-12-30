/**
 * Runs the whole API for one test file: a disposable PostgreSQL database (real migrations + seed),
 * an unused Redis database, and local fakes for the AI service and the mail server.
 * Nothing here touches the development database, Gemini or real mailboxes.
 */
require('reflect-metadata');
require('dotenv/config');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Client } = require('pg');
const { createClient } = require('redis');

const PASSWORD = 'Seed123!';
const EMAIL = {
  sysadmin: 'system.admin@example.com',
  padmin: 'project.admin@example.com',
  manager: 'manager@example.com',
  member: 'member@example.com',
  viewer: 'viewer@example.com',
};
const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

/** `ai.reply(path, bodyOrFunction)`; a function gets the request body and may return `{ status, body }` via `ai.fail`. */
async function fakeAi() {
  const replies = new Map();
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = raw;
      try { body = JSON.parse(raw); } catch { /* multipart */ }
      calls.push({ path: req.url, body, key: req.headers['x-api-key'] });
      const reply = replies.get(req.url);
      if (reply === undefined) return res.writeHead(503).end('{}');
      const value = typeof reply === 'function' ? await reply(body) : reply;
      if (value?.destroy) return res.destroy();
      if (value?.lines) {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        for (const line of value.lines) res.write(typeof line === 'string' ? `${line}\n` : `${JSON.stringify(line)}\n`);
        return res.end();
      }
      const failed = value?.failStatus;
      res.writeHead(failed ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(failed ? { detail: value.detail ?? 'upstream secret detail' } : value));
    });
  });
  return {
    port: await listen(server),
    calls,
    reply: (path, value) => replies.set(`/api/v1/${path}`, value),
    fail: (failStatus, detail) => ({ failStatus, detail }),
    reset: () => { replies.clear(); calls.length = 0; },
    close: () => { server.closeAllConnections(); server.close(); },
  };
}

async function fakeSmtp() {
  const mails = [];
  const state = { reject: false };
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    let data = null;
    let to = '';
    let buffer = '';
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let end;
      while ((end = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data !== null) {
          if (line === '.') {
            // Undo quoted-printable so links can be read back.
            const text = data.join('\n').replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
            mails.push({ to, text });
            data = null;
            socket.write('250 ok\r\n');
          } else data.push(line);
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250 test\r\n');
        else if (/^RCPT/i.test(line)) {
          to = /<(.*)>/.exec(line)[1];
          socket.write(state.reject ? '550 no\r\n' : '250 ok\r\n');
        } else if (/^DATA/i.test(line)) { data = []; socket.write('354 go\r\n'); }
        else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  return { port: await listen(server), mails, state, close: () => { for (const s of sockets) s.destroy(); server.close(); } };
}

/** Redis has 16 databases; 0 is the development one. Takes a free one, and cleans up after a crashed run. */
async function claimRedis(base) {
  for (let index = 1; index < 16; index++) {
    const url = new URL(base);
    url.pathname = `/${index}`;
    const client = createClient({ url: url.toString() });
    client.on('error', () => {});
    await client.connect();
    const ours = (await client.dbSize()) === 0 || (await client.exists('e2e:owned'));
    if (ours && (await client.set('e2e:lock', '1', { NX: true, EX: 600 }))) {
      for await (const keys of client.scanIterator({ MATCH: 'auth:*' })) if (keys.length) await client.del(keys);
      await client.set('e2e:owned', '1');
      return { url: url.toString(), client, close: async () => { await client.flushDb(); await client.quit(); } };
    }
    await client.quit();
  }
  throw new Error('No free Redis database for the end-to-end tests');
}

class ApiClient {
  constructor(base) { this.base = base; this.cookies = new Map(); }
  get cookie() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '); }
  async request(method, path, body, headers = {}) {
    const form = body instanceof FormData;
    const response = await fetch(`${this.base}/api/v1${path}`, {
      method,
      headers: { ...(this.cookies.size ? { Cookie: this.cookie } : {}), ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : form ? body : typeof body === 'string' ? body : JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie()) {
      const [, key, value] = /^([^=]+)=([^;]*)/.exec(line);
      if (value) this.cookies.set(key, value); else this.cookies.delete(key);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buffer.toString('utf8')); } catch { /* file or stream */ }
    return { status: response.status, json, data: json?.data, error: json?.error, meta: json?.meta, buffer, headers: response.headers };
  }
  get(path, headers) { return this.request('GET', path, undefined, headers); }
  post(path, body) { return this.request('POST', path, body); }
  put(path, body) { return this.request('PUT', path, body); }
  patch(path, body) { return this.request('PATCH', path, body); }
  delete(path) { return this.request('DELETE', path); }
}

/** The call must succeed; returns its data. */
async function ok(promise) {
  const result = await promise;
  assert.ok(result.status < 300, `expected success, got ${result.status} ${JSON.stringify(result.json)}`);
  return result.data;
}
/** The call must fail with this status, and with this error code when one is given. */
async function fails(promise, status, error) {
  const result = await promise;
  assert.equal(result.status, status, `expected ${status} ${error ?? ''}, got ${result.status} ${JSON.stringify(result.json)}`);
  if (error) assert.equal(result.error, error);
  return result;
}

async function startApp({ port = 0 } = {}) {
  const [ai, smtp] = [await fakeAi(), await fakeSmtp()];
  const redis = await claimRedis(process.env.REDIS_URL || 'redis://localhost:6379');
  const database = `codex_e2e_${randomUUID().replaceAll('-', '')}`;
  const { createDatabaseOptions } = require('../../src/database/database.config');
  const options = createDatabaseOptions();
  const admin = new Client({ host: options.host, port: options.port, user: options.username, password: options.password, database: options.database });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${database}"`);

  const folder = mkdtempSync(join(tmpdir(), 'datn-e2e-'));
  const home = process.cwd();
  process.chdir(folder); // uploads are stored under the working directory
  Object.assign(process.env, {
    RATE_LIMIT_PER_MINUTE: '100000', AI_RATE_LIMIT_PER_MINUTE: '100000', INVITATIONS_PER_DAY: '1000', AI_SERVICE_API_KEY: 'e2e-ai-key',
    DB_NAME: database, REDIS_URL: redis.url, NODE_ENV: 'test',
    AI_AGENT_BASE_URL: `http://127.0.0.1:${ai.port}`,
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_SECURE: 'false', SMTP_USER: '', SMTP_PASSWORD: '',
    SMTP_FROM: 'test@example.test', APP_WEB_URL: 'http://localhost:5173',
    SEED_DEFAULT_PASSWORD: PASSWORD, COOKIE_SECURE: 'false', COOKIE_DOMAIN: '',
    JWT_ACCESS_SECRET: 'e2e-access-secret', JWT_REFRESH_SECRET: 'e2e-refresh-secret',
  });
  for (const key of ['SEED_SYSTEM_ADMIN_EMAIL', 'SEED_PROJECT_ADMIN_EMAIL', 'SEED_MANAGER_EMAIL', 'SEED_MEMBER_EMAIL', 'SEED_VIEWER_EMAIL', 'SEED_PROJECT_KEY', 'SEED_PROJECT_NAME']) delete process.env[key];

  let app;
  const close = async () => {
    if (app) await app.close();
    ai.close();
    smtp.close();
    await redis.close();
    await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await admin.end();
    process.chdir(home);
    rmSync(folder, { recursive: true, force: true });
  };
  try {
    const { DataSource } = require('typeorm');
    const migrator = new DataSource(createDatabaseOptions());
    await migrator.initialize();
    await migrator.runMigrations();
    const { seed } = require('../../src/database/seeds/seed');
    await seed(migrator);
    await migrator.destroy();

    const { NestFactory } = require('@nestjs/core');
    const { AppModule } = require('../../src/app.module');
    const { configureApp } = require('../../src/app.setup');
    app = await NestFactory.create(AppModule, { logger: process.env.E2E_LOG ? undefined : false });
    configureApp(app);
    await app.listen(port, '127.0.0.1');
  } catch (error) {
    await close();
    throw error;
  }
  if (!process.env.E2E_LOG) console.error = () => {};

  const base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  const db = app.get(require('typeorm').DataSource);
  const signIn = async (email, password = PASSWORD) => {
    const client = new ApiClient(base);
    client.me = await ok(client.post('/auth/login', { email, password }));
    return client;
  };
  const as = {};
  for (const [name, email] of Object.entries(EMAIL)) as[name] = await signIn(email);
  as.nobody = new ApiClient(base);

  let counter = 0;
  const unique = (prefix = 'X') => `${prefix}${(++counter).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  /** A new active account that belongs to no project. */
  const newUser = async (fields = {}) => {
    const name = unique('user').toLowerCase();
    const data = { email: `${name}@example.test`, userName: name, fullName: `User ${name}`, password: PASSWORD, ...fields };
    await ok(as.sysadmin.post('/admin/users', data));
    return signIn(data.email.toLowerCase(), data.password);
  };
  const roles = Object.fromEntries((await ok(as.sysadmin.get('/roles'))).map((r) => [r.code, r.id]));
  /** A new project owned by project.admin, with one person per role unless `members` says otherwise. */
  const newProject = async (fields = {}, members = ['manager', 'member', 'viewer']) => {
    const project = await ok(as.padmin.post('/projects', { name: unique('Project '), projectKey: unique('K').toUpperCase(), ...fields }));
    for (const name of members) await ok(as.padmin.post(`/projects/${project.id}/members`, { userId: as[name].me.id, roleId: roles[name] }));
    const { board, columns } = await ok(as.padmin.get(`/projects/${project.id}/board`));
    const url = `/projects/${project.id}`;
    const [todo, doing, done] = columns;
    const newTask = (body = {}, who = as.padmin) => ok(who.post(`${url}/tasks`, { title: unique('Task '), statusId: todo.status.id, ...body }));
    return { ...project, url, board, columns, todo, doing, done, newTask };
  };
  return { app, base, db, ai, smtp, redis: redis.client, as, roles, signIn, newUser, newProject, unique, close, ApiClient };
}

/** Local calendar date in Vietnam, `days` from today. */
const day = (days = 0) => new Date(Date.now() + 7 * 3600000 + days * 86400000).toISOString().slice(0, 10);
/** Next Monday, so date-based capacity examples never depend on the weekday the tests run on. */
const monday = () => { let d = 1; while (new Date(`${day(d)}T00:00:00Z`).getUTCDay() !== 1) d++; return d; };
const until = async (check, what = 'condition', ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
};
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

module.exports = { startApp, ok, fails, day, monday, until, PASSWORD, EMAIL, UNKNOWN_ID };
