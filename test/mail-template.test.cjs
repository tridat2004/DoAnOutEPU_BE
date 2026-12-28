const test = require('node:test');
const assert = require('node:assert/strict');
const { renderMailHtml, renderMailText } = require('../src/shared/mail/mail-template');

const content = {
  heading: 'Join <script>alert(1)</script>',
  body: ['A & B "invited" you'],
  details: [{ label: 'Project', value: '<img src=x onerror=alert(1)>' }],
  button: { label: 'View', url: 'http://localhost:5173/invite?a=1&b="x"#token=abc' },
  note: 'Expires in 7 days.',
};

test('names typed by people cannot add markup to an email', () => {
  const html = renderMailHtml(content);
  assert.doesNotMatch(html, /<script|<img src=x/);
  assert.match(html, /A &amp; B &quot;invited&quot; you/);
  assert.match(html, /href="http:\/\/localhost:5173\/invite\?a=1&amp;b=&quot;x&quot;#token=abc"/);
});

test('the plain text version has everything needed to act on the email', () => {
  const text = renderMailText(content);
  for (const part of ['A & B "invited" you', 'Project: ', content.button.url, 'Expires in 7 days.']) assert.ok(text.includes(part));
  assert.doesNotMatch(renderMailText({ heading: 'x', body: ['Only this'], note: 'n' }), /undefined/);
});
