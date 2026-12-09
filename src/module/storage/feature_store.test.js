/**
 * feature_store.js write-through: data survives a restart (load from storagePort), deletes propagate,
 * OAuth tokens are never written, and a failed write is retried on the next change.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureStore } from './feature_store.js';
import { createMemoryStorage } from '../dev_adapters/memory_storage.js';

const U = '11111111-1111-4111-8111-111111111111';

async function boot(storage) {
  const fs = createFeatureStore();
  fs.useStorage(storage);
  await fs.load(storage);
  return fs;
}

test('feature store data survives a restart; deletes propagate; calendar tokens are never persisted', async () => {
  const storage = createMemoryStorage();
  const a = await boot(storage);
  const ev = await a.createEvent(U, { title: 'Read ch.1', date: '2026-12-01' });
  await a.upsertUserStreak(U, { current_streak: 3, longest_streak: 5, last_completed_date: '2026-11-30' });
  const g = await a.createStudyGroup(U, { name: 'Squad' });
  await a.createCommunityShare(U, { title: 'My notes', course_tag: 'Physics' });
  await a.saveCalendarConnection(U, { access_token: 'ya29.SECRET', refresh_token: 'r-SECRET' });

  assert.ok(!JSON.stringify(await storage.loadFeatureRows()).includes('SECRET'), 'no OAuth token in the database');

  const b = await boot(storage);
  assert.deepEqual((await b.listEvents(U)).map((e) => e.title), ['Read ch.1']);
  assert.equal((await b.getUserStreak(U)).current_streak, 3);
  assert.equal((await b.listUserStudyGroups(U))[0].group_id, g.group_id);
  assert.equal((await b.listCommunityShares()).length, 1);
  assert.equal(await b.getCalendarConnection(U), null, 'user reconnects Google after a restart');

  await b.deleteEvent(U, ev.id);
  assert.deepEqual(await (await boot(storage)).listEvents(U), []);
});

test('a failed database write rejects the call and is retried on the next write', async () => {
  const storage = createMemoryStorage();
  const fs = await boot(storage);
  const real = storage.saveFeatureRows.bind(storage);
  storage.saveFeatureRows = async () => { throw new Error('db down'); };
  await assert.rejects(fs.createEvent(U, { title: 'A', date: '2026-12-01' }), /db down/);

  storage.saveFeatureRows = real;
  await fs.createEvent(U, { title: 'B', date: '2026-12-02' });
  assert.deepEqual((await (await boot(storage)).listEvents(U)).map((e) => e.title), ['A', 'B']);
});

test('study groups: join twice reports already_member; leaving hands over ownership; the last member deletes the group (D-18/D-19)', async () => {
  const storage = createMemoryStorage();
  const fs = await boot(storage);
  const V = 'user-v';
  const g = await fs.createStudyGroup(U, { name: 'Squad' });
  assert.equal((await fs.joinStudyGroup(V, g.invite_code)).already_member, false);
  assert.equal((await fs.joinStudyGroup(V, g.invite_code)).already_member, true);
  assert.equal(await fs.leaveStudyGroup(U, g.group_id), true);
  assert.equal(await fs.leaveStudyGroup(U, g.group_id), false, 'not a member any more');
  assert.equal((await fs.getGroupStreakLeaderboard()).length, 1, 'still has a member');
  assert.equal(await fs.leaveStudyGroup(V, g.group_id), true);
  assert.deepEqual(await (await boot(storage)).getGroupStreakLeaderboard(), [], 'empty group is gone after restart too');
});
