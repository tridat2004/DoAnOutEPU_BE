const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mentionedUserIds } = require('../src/modules/tasks/mentions');

const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const tag = (userId) => `<span class="mention" data-type="mention" data-id="${userId}" data-label="A B" data-mention-suggestion-char="@">@A B</span>`;

test('finds each mentioned person once', () => {
  assert.deepEqual(mentionedUserIds(`<p>${tag(id(1))} and ${tag(id(2))} ${tag(id(1))}</p>`), [id(1), id(2)]);
});

test('ignores plain text, other tags and malformed ids', () => {
  assert.deepEqual(mentionedUserIds(`<p>@A B &lt;span data-type="mention" data-id="${id(1)}"&gt;</p><span data-id="${id(1)}">x</span>${tag("1' OR 1=1")}<a data-type="mention" data-id="${id(1)}">x</a>`), []);
});

test('caps the number of people one comment can notify', () => {
  assert.equal(mentionedUserIds(Array.from({ length: 50 }, (_, n) => tag(id(n))).join('')).length, 20);
});
