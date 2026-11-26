// Unit checks for session_auth.js (run by `npm test`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, createSessionToken, verifySessionToken, SESSION_TTL_MS } from './session_auth.js';

test('session_auth: scrypt hashes verify, never equal the password, and reject placeholders', async () => {
  const h = await hashPassword('correct horse');
  assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.notEqual(h, await hashPassword('correct horse')); // per-user salt
  assert.equal(await verifyPassword('correct horse', h), true);
  assert.equal(await verifyPassword('wrong horse', h), false);
  assert.equal(await verifyPassword('anything', 'dev_hash'), false);
});

test('session_auth: tokens expire and depend on the secret', () => {
  const id = '00000000-0000-4000-8000-000000000001', t0 = 1_000_000;
  const tok = createSessionToken(id, 'secret-a', t0);
  assert.equal(verifySessionToken(tok, 'secret-a', t0 + 1), id);
  assert.equal(verifySessionToken(tok, 'secret-b', t0 + 1), null);
  assert.equal(verifySessionToken(tok, 'secret-a', t0 + SESSION_TTL_MS + 1), null);
  assert.equal(verifySessionToken('garbage', 'secret-a', t0), null);
});
