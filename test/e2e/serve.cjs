/**
 * The API that the frontend browser tests run against: same disposable database and fakes as harness.cjs, on a
 * fixed port, with canned AI answers. Started by jira-v2-fe/e2e/global-setup.ts, stopped with the message "stop".
 */
const http = require('node:http');
const { startApp } = require('./harness.cjs');

const API_PORT = Number(process.env.E2E_API_PORT || 3100);
const MAIL_PORT = Number(process.env.E2E_MAIL_PORT || 3199);

async function main() {
  const t = await startApp({ port: API_PORT });

  // A task called "AI down" makes the AI fail, so both paths can be seen in the browser.
  t.ai.reply('recommend-assignee', ({ task, candidates }) =>
    task.title.includes('AI down')
      ? t.ai.fail(500)
      : { picks: candidates.slice(0, 3).map((c, i) => ({ id: c.id, score: 95 - i * 10, reason: `Fake AI reason ${i + 1}`, risk: '' })) });
  t.ai.reply('task-skills/extract', ({ catalog }) => ({ skills: [{ skillId: catalog.find((s) => s.name === 'React').id, level: 3 }] }));
  t.ai.reply('sprint-plan/stream', (body) => {
    if (body.tasks.some((task) => task.title.includes('AI down'))) return t.ai.fail(500);
    const step = { step: 1, kind: 'tool', tool: 'get_backlog', thought: 'Looking at the backlog', output: `${body.tasks.length} tasks` };
    const person = body.members.find((m) => m.skills.length) ?? body.members[0];
    return { lines: [
      { type: 'thinking', step: 1, maxSteps: 8 },
      { type: 'step', data: step },
      { type: 'result', data: {
        assignments: body.tasks.map((task) => ({ taskId: task.id, userId: person.id, reason: 'Fake agent reason', skillFit: 1, warnings: [] })),
        summary: 'Fake agent plan', memberLoads: [], trace: [step], completedByAgent: true, steps: 1, model: 'fake',
      } },
    ] };
  });

  // Mail that the app sent, so a test can open the link inside.
  const mailbox = http.createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(t.smtp.mails));
  });
  await new Promise((resolve) => mailbox.listen(MAIL_PORT, '127.0.0.1', resolve));

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    mailbox.close();
    await t.close();
    process.exit(0);
  };
  process.on('message', (message) => { if (message === 'stop') void stop(); });
  process.on('disconnect', () => void stop()); // the test runner died
  process.send?.('ready');
}

main().catch((error) => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
