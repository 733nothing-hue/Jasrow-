import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdaptiveQualityGovernor,
  BoundedLRUCache,
  buildFrameBatchPlan,
  evaluateThroughput,
  SubsystemCircuitBreaker,
  TARGET_FRAMES_PER_3H,
  TARGET_FPS_FOR_26100_3H,
} from './systemGovernor';
import {
  buildSakugaPrompt,
  buildSakugaTrailerProject,
  isSakugaGenerator,
  SAKUGA_PRESET_LIST,
} from './sakugaArtistSystem';
import {
  computeProjectSignature,
  saveProjectToStorage,
  StorageLike,
} from '../utils/projectStorage';

test('26,100 frames per 3 hours math calculates exact budget and headroom', () => {
  assert.equal(TARGET_FRAMES_PER_3H, 26100);
  assert.ok(Math.abs(TARGET_FPS_FOR_26100_3H - 2.4167) < 0.001);

  const fast = evaluateThroughput(25); // 40 fps
  assert.equal(fast.meetsTarget, true);
  assert.ok(fast.projectedFramesPer3Hours > 400_000);
  assert.ok(fast.headroomRatio > 15);
  assert.ok(fast.episodeMinutesAt24Fps > 18);

  const slow = evaluateThroughput(600); // 1.67 fps
  assert.equal(slow.meetsTarget, false);
  assert.ok(slow.projectedTimeHoursFor26100 > 3);
});

test('BoundedLRUCache enforces entry and byte limits and tracks hit rate', () => {
  const evicted: string[] = [];
  const cache = new BoundedLRUCache<string, string>(3, 250, (k) => evicted.push(k));
  cache.set('a', '1', 100);
  cache.set('b', '2', 100);
  assert.equal(cache.get('a'), '1'); // refresh a
  cache.set('c', '3', 100); // triggers eviction of oldest (b) due to 250 byte cap
  assert.equal(cache.has('b'), false);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.has('c'), true);
  assert.ok(evicted.includes('b'));
  assert.ok(cache.hitRate > 0);
});

test('SubsystemCircuitBreaker opens after threshold failures and recovers after cooldown', async () => {
  const breaker = new SubsystemCircuitBreaker('TestUnit', 2, 100);
  assert.equal(breaker.canExecute(1000), true);

  breaker.recordFailure(1000);
  assert.equal(breaker.canExecute(1010), true);

  breaker.recordFailure(1020);
  assert.equal(breaker.canExecute(1050), false);
  assert.equal(breaker.getSnapshot(1050).state, 'open');

  // After cooldown -> half_open
  assert.equal(breaker.canExecute(1150), true);
  breaker.recordSuccess();
  assert.equal(breaker.getSnapshot(1160).state, 'closed');
});

test('AdaptiveQualityGovernor steps down on heavy frames and recovers on fast frames', () => {
  const gov = new AdaptiveQualityGovernor();
  assert.equal(gov.getCurrentTier(), 'ultra');

  for (let i = 0; i < 10; i++) {
    gov.recordFrameTime(65, 1000 + i * 100);
  }
  assert.equal(gov.getCurrentTier(), 'balanced');

  // Flush rolling window with fast frames across recovery cooldowns (performance -> balanced -> ultra)
  for (let i = 0; i < 32; i++) {
    gov.recordFrameTime(8, 5000 + i * 350);
  }
  assert.equal(gov.getCurrentTier(), 'ultra');
});

test('buildFrameBatchPlan keeps chunk slice interactive for 26,100-frame workloads', () => {
  const plan = buildFrameBatchPlan(26_100, 16);
  assert.equal(plan.totalFrames, 26_100);
  assert.ok(plan.chunkSize >= 1 && plan.chunkSize <= 12);
  assert.ok(plan.totalChunks > 2000);
  assert.ok(plan.estimatedTotalSeconds < 10800);
});

test('Sakuga Artist System exposes 4 elemental styles and builds synced 60s trailer', () => {
  assert.equal(SAKUGA_PRESET_LIST.length, 4);
  const project = buildSakugaTrailerProject({ duration: 60, aspectRatio: '16:9', fps: 24 });
  assert.equal(project.duration, 60);
  assert.equal(project.fps, 24);
  assert.ok(project.videoClips.length >= 10);
  assert.ok(project.audioClips.length >= 3);

  const sumDur = project.videoClips.reduce((s, c) => s + c.duration, 0);
  assert.ok(Math.abs(sumDur - 60) < 0.05);

  for (const clip of project.videoClips) {
    assert.equal(isSakugaGenerator(clip.generatorType), true);
  }

  const prompt = buildSakugaPrompt('water_slash', 'Hero leaps over river', '16:9');
  assert.ok(prompt.toLowerCase().includes('ukiyo-e'));
  assert.ok(prompt.includes('Hero leaps over river'));
});

test('projectStorage recovers from QuotaExceededError by clearing transient AI cache', () => {
  const store = new Map<string, string>();
  store.set('jarsow_aihub_cache_v1', 'large-transient-cache');
  let failOnce = true;

  const mockStorage: StorageLike = {
    getItem: (k) => store.get(k) ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      if (failOnce) {
        failOnce = false;
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
  };

  const proj = buildSakugaTrailerProject({ duration: 30 });
  const sig1 = computeProjectSignature(proj);
  const sig2 = computeProjectSignature({ ...proj, name: 'Renamed' });
  assert.notEqual(sig1, sig2);

  const res = saveProjectToStorage(proj, mockStorage, 123456);
  assert.equal(res.ok, true);
  assert.equal(res.recoveredFromQuota, true);
  assert.equal(store.has('jarsow_aihub_cache_v1'), false);
});
