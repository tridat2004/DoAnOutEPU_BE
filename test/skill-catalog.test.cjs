const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSkillName, normalizeCategory } = require('../src/modules/talent/skill-catalog.policy.ts');

test('real skill names are accepted and tidied', () => {
  for (const name of ['C#', 'C++', '.NET', 'CI/CD', 'Node.js', 'Spring Boot', 'Tiếng Anh kỹ thuật']) assert.ok(normalizeSkillName(name), name);
  assert.equal(normalizeSkillName('  Spring    Boot '), 'Spring Boot');
});

test('junk, markup, soft skills and bad lengths are rejected', () => {
  for (const name of ['', 'a', 'x'.repeat(61), '<b>x</b>', 'drop table;--', 'Teamwork', 'ENGLISH', 'Microsoft Office', null, 42]) {
    assert.equal(normalizeSkillName(name), null, String(name));
  }
});

test('unknown categories fall back to Other, known ones are case-insensitive', () => {
  assert.equal(normalizeCategory('devops'), 'DevOps');
  assert.equal(normalizeCategory('Mobile'), 'Mobile');
  assert.equal(normalizeCategory('wizardry'), 'Other');
  assert.equal(normalizeCategory(undefined), 'Other');
});
