import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getNextWeeklyRun } from './scheduling.ts';

test('weekly schedules use the configured local time zone', () => {
  const wednesday = new Date('2026-12-09T12:00:00.000Z');
  const nextSundayAtSix = getNextWeeklyRun(wednesday, 0, '06:00', 'Africa/Johannesburg');
  assert.equal(nextSundayAtSix.toISOString(), '2026-12-13T04:00:00.000Z');

  const afterSundayRun = new Date('2026-12-13T04:30:00.000Z');
  const followingRun = getNextWeeklyRun(afterSundayRun, 0, '06:00', 'Africa/Johannesburg');
  assert.equal(followingRun.toISOString(), '2026-12-20T04:00:00.000Z');
});

test('invalid schedule values are rejected', () => {
  assert.throws(() => getNextWeeklyRun(new Date(), 7, '06:00', 'Africa/Johannesburg'));
  assert.throws(() => getNextWeeklyRun(new Date(), 0, '25:30', 'Africa/Johannesburg'));
  assert.throws(() => getNextWeeklyRun(new Date(), 0, '06:00', 'Not/A_Timezone'));
});
