import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomRegistry, normalizeCode, CODE_ALPHABET, CODE_LENGTH } from '../src/rooms.js';

test('codes use the safe alphabet and fixed length', () => {
  const reg = new RoomRegistry();
  for (let i = 0; i < 200; i++) {
    const { code } = reg.create({ id: i });
    assert.equal(code.length, CODE_LENGTH);
    for (const ch of code) assert.ok(CODE_ALPHABET.includes(ch), `bad char ${ch}`);
  }
  assert.equal(reg.rooms.size, 200);
});

test('normalizeCode accepts lowercase and spaces, rejects junk', () => {
  assert.equal(normalizeCode(' abcde '), 'ABCDE');
  assert.equal(normalizeCode('ABC'), null);
  assert.equal(normalizeCode('ABCD0'), null, 'zero is not in the alphabet');
  assert.equal(normalizeCode(42), null);
});

test('second player joins, third is refused', () => {
  const reg = new RoomRegistry();
  const a = {}, b = {}, c = {};
  const { code } = reg.create(a);
  assert.deepEqual(reg.join(code.toLowerCase(), b), { code, slot: 1 });
  assert.deepEqual(reg.join(code, c), { error: 'full' });
  assert.equal(reg.peerOf(code, a), b);
  assert.equal(reg.peerOf(code, b), a);
});

test('unknown room and bad code', () => {
  const reg = new RoomRegistry();
  assert.deepEqual(reg.join('ZZZZZ', {}), { error: 'not_found' });
  assert.deepEqual(reg.join('nope', {}), { error: 'bad_code' });
});

test('leaving returns the peer and empty rooms are deleted', () => {
  const reg = new RoomRegistry();
  const a = {}, b = {};
  const { code } = reg.create(a);
  reg.join(code, b);
  assert.equal(reg.leave(code, a), b);
  assert.equal(reg.rooms.size, 1);
  assert.equal(reg.leave(code, b), null);
  assert.equal(reg.rooms.size, 0);
});

test('sweep removes rooms that waited too long, keeps full ones', () => {
  let now = 0;
  const reg = new RoomRegistry({ now: () => now, waitingTtlMs: 1000 });
  const host = {};
  reg.create(host);
  const full = reg.create({});
  reg.join(full.code, {});
  now = 5000;
  assert.deepEqual(reg.sweep(), [host]);
  assert.equal(reg.rooms.size, 1);
});

test('code collisions are retried', () => {
  // A fake RNG that repeats the same code twice, then changes.
  const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5];
  let i = 0;
  const reg = new RoomRegistry({ random: () => seq[i++ % seq.length] });
  const a = reg.create({});
  const b = reg.create({});
  assert.notEqual(a.code, b.code);
});

test('server_full when the cap is reached', () => {
  const reg = new RoomRegistry({ maxRooms: 1 });
  reg.create({});
  assert.deepEqual(reg.create({}), { error: 'server_full' });
});
