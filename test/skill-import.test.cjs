const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AxiosError } = require('axios');
const { mapSkillImportError, validateSuggestions } = require('../src/modules/talent/skill-import.service');

const upstream = (status, detail, code) => {
  const err = new AxiosError('upstream', code);
  if (status) err.response = { status, data: { detail }, headers: {}, config: {}, statusText: '' };
  return err;
};
const body = (exception) => ({ status: exception.getStatus(), ...exception.getResponse() });

test('502/503 never forward upstream detail', () => {
  for (const [status, code] of [[502, 'SKILL_IMPORT_INVALID_RESULT'], [503, 'SKILL_IMPORT_UNAVAILABLE']]) {
    const res = body(mapSkillImportError(upstream(status, 'Gemini API key is invalid or lacks access')));
    assert.equal(res.status, status);
    assert.equal(res.error, code);
    assert.doesNotMatch(res.message, /Gemini/);
  }
});

test('413/422 only forward allowlisted parser messages', () => {
  const known = body(mapSkillImportError(upstream(422, 'Invalid PDF.')));
  assert.equal(known.status, 400);
  assert.equal(known.error, 'SKILL_IMPORT_UNREADABLE_CV');
  assert.equal(known.message, 'Invalid PDF.');
  const unknown = body(mapSkillImportError(upstream(422, 'zipfile.BadZipFile: /tmp/x internal')));
  assert.equal(unknown.message, 'Unable to read this CV. Paste the text instead.');
  const pydantic = body(mapSkillImportError(upstream(422, [{ loc: ['body'], msg: 'x' }])));
  assert.equal(pydantic.message, 'Unable to read this CV. Paste the text instead.');
});

test('timeout, busy and network failures map to fixed codes', () => {
  assert.equal(body(mapSkillImportError(upstream(0, null, 'ECONNABORTED'))).error, 'SKILL_IMPORT_TIMEOUT');
  assert.equal(body(mapSkillImportError(upstream(504))).error, 'SKILL_IMPORT_TIMEOUT');
  assert.equal(body(mapSkillImportError(upstream(429))).error, 'SKILL_IMPORT_BUSY');
  assert.equal(body(mapSkillImportError(upstream(0, null, 'ECONNREFUSED'))).error, 'SKILL_IMPORT_UNAVAILABLE');
  assert.equal(body(mapSkillImportError(new Error('boom'))).error, 'SKILL_IMPORT_UNAVAILABLE');
});

test('suggestions are validated against the catalog actually sent', () => {
  const sent = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  assert.deepEqual(validateSuggestions([{ skillId: 'a', level: 3, extra: 1 }], sent), [{ skillId: 'a', level: 3 }]);
  assert.equal(validateSuggestions([{ skillId: 'c', level: 3 }], sent), null);
  assert.equal(validateSuggestions([{ skillId: 'a', level: 3 }, { skillId: 'a', level: 2 }], sent), null);
  assert.equal(validateSuggestions([{ skillId: 'a', level: 6 }], sent), null);
  assert.equal(validateSuggestions('nope', sent), null);
});
