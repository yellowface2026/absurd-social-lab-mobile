import test from 'node:test';
import assert from 'node:assert/strict';
import { saveCharacter } from '../src/logic/personas.ts';

test('creation requires only a name and produces distinct IDs even for non-Latin names', () => {
  const first = saveCharacter([], { name: '月' }, '2026-01-01');
  const second = saveCharacter(first.personas, { name: '星' }, '2026-01-01');
  assert.notEqual(first.character.id, second.character.id);
  assert.equal(saveCharacter(second.personas, { name: ' 月 ' }, '2026-01-01'), undefined);
  assert.equal(saveCharacter([], { name: ' ' }, '2026-01-01'), undefined);
});

test('editing preserves identity, creation date and legacy data, including after a rename', () => {
  const { character } = saveCharacter([], { name: 'Puddle' }, '2026-01-01');
  const original = { ...character, catchphrase: 'Splash' };
  const edited = saveCharacter([original], {
    name: ' Pond ', tags: ' wet, , watery ', occupation: 'Puddle', backstory: 'Rain',
  }, '2026-02-01', character.id);
  assert.equal(edited.personas.length, 1);
  assert.equal(edited.character.id, character.id);
  assert.equal(edited.character.createdAt, character.createdAt);
  assert.equal(edited.character.catchphrase, 'Splash');
  assert.equal(edited.character.name, 'Pond');
  assert.deepEqual(edited.character.tags, ['wet', 'watery']);
  assert.equal(edited.character.backstory, 'Rain');
  assert.equal(saveCharacter(edited.personas, { name: 'Pond' }, '2026-02-01', 'missing'), undefined);
});
