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

test('every new skill a CV import can return fits in one confirm request', () => {
  require('reflect-metadata');
  const { plainToInstance } = require('class-transformer');
  const { validateSync } = require('class-validator');
  const { sanitizeNewSkills } = require('../src/modules/talent/skill-import.service.ts');
  const { PendingSkillsDto } = require('../src/modules/talent/talent.dto.ts');
  const { SkillCatalogService } = require('../src/modules/talent/skill-catalog.service.ts');
  const raw = Array.from({ length: 80 }, (_, i) => ({ name: `Tool number ${i}`, category: 'Other', level: 3, evidence: 'x' }));
  const returned = sanitizeNewSkills(raw, []);
  assert.ok(returned.length > 30);
  const skills = returned.map(({ name, category }) => ({ name, category }));
  assert.deepEqual(validateSync(plainToInstance(PendingSkillsDto, { skills })), []);
  const service = new SkillCatalogService({ transaction: () => 'reached the database' });
  assert.equal(service.resolveOrCreatePending({ id: 'u' }, skills), 'reached the database');
  assert.ok(validateSync(plainToInstance(PendingSkillsDto, { skills: [...skills, { name: 'One more' }] })).length > 0);
});
