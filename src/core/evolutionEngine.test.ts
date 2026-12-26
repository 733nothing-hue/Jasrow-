import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLevelFromXp,
  createInitialEvolutionState,
  EVOLUTION_INTERVAL_MS,
  formatCountdown,
  generateDailyUpgradeWorkflowYaml,
  getNextCycleCountdownMs,
  isCycleDue,
  MAX_EVOLUTION_HISTORY,
  runMonotonicUpgradeCycle,
} from './evolutionEngine';
import { DEFAULT_CHARACTERS } from './characterStudio';
import { buildSakugaTrailerProject } from './sakugaArtistSystem';
import { systemGovernor } from './systemGovernor';

test('isCycleDue respects enabled flag and 24-hour interval', () => {
  const now = 1_700_000_000_000;
  assert.equal(isCycleDue({ enabled: false, lastCycleAt: null }, now), false);
  assert.equal(isCycleDue({ enabled: true, lastCycleAt: null }, now), true);
  assert.equal(isCycleDue({ enabled: true, lastCycleAt: now - 1000 }, now), false);
  assert.equal(
    isCycleDue({ enabled: true, lastCycleAt: now - EVOLUTION_INTERVAL_MS }, now),
    true
  );
  assert.equal(getNextCycleCountdownMs(now - EVOLUTION_INTERVAL_MS + 60_000, now), 60_000);
  assert.equal(formatCountdown(0), 'Due now');
  assert.equal(formatCountdown(2 * 3600_000 + 15 * 60_000), '2h 15m');
});

test('runMonotonicUpgradeCycle ONLY levels up and never drops bestScore or level', () => {
  const project = buildSakugaTrailerProject({ duration: 30 });
  const initial = createInitialEvolutionState();

  // First cycle with strong conditions
  const first = runMonotonicUpgradeCycle(initial, {
    project,
    characters: DEFAULT_CHARACTERS,
    governorSnapshot: systemGovernor.getSnapshot(),
    storagePersisted: true,
    checkpointCount: 5,
    serviceWorkerActive: true,
    checkpointId: 'cp_1',
    checkpointLabel: 'Pre-Upgrade #1',
    source: 'scheduled_24h',
    nowMs: 1_700_000_000_000,
  });

  assert.equal(first.nextState.cycleCount, 1);
  assert.ok(first.nextState.totalXp > 0);
  assert.equal(first.nextState.subsystems.memory.bestScore, 100);

  // Second cycle with degraded conditions MUST NOT drop level or bestScore!
  const second = runMonotonicUpgradeCycle(first.nextState, {
    project: { ...project, videoClips: [], audioClips: [], textClips: [] },
    characters: [],
    governorSnapshot: systemGovernor.getSnapshot(),
    storagePersisted: false,
    checkpointCount: 0,
    serviceWorkerActive: false,
    checkpointId: 'cp_2',
    checkpointLabel: 'Pre-Upgrade #2',
    source: 'manual',
    nowMs: 1_700_000_000_000 + EVOLUTION_INTERVAL_MS,
  });

  assert.equal(second.nextState.cycleCount, 2);
  assert.ok(second.nextState.overallLevel >= first.nextState.overallLevel);
  assert.equal(second.nextState.subsystems.memory.bestScore, 100);
  assert.ok(
    second.nextState.subsystems.memory.level >= first.nextState.subsystems.memory.level
  );
  assert.ok(
    second.nextState.subsystems.characters.bestScore >=
      first.nextState.subsystems.characters.bestScore
  );
  assert.ok(second.nextState.recommendations.length > 0);
});

test('evolution history caps safely at MAX_EVOLUTION_HISTORY and workflow YAML is valid', () => {
  const project = buildSakugaTrailerProject({ duration: 15 });
  let state = createInitialEvolutionState();
  for (let i = 0; i < MAX_EVOLUTION_HISTORY + 5; i++) {
    state = runMonotonicUpgradeCycle(state, {
      project,
      characters: DEFAULT_CHARACTERS,
      governorSnapshot: systemGovernor.getSnapshot(),
      storagePersisted: true,
      checkpointCount: 3,
      serviceWorkerActive: true,
      checkpointId: `cp_${i}`,
      checkpointLabel: `Cycle #${i + 1}`,
      source: 'scheduled_24h',
      nowMs: 1_700_000_000_000 + i * EVOLUTION_INTERVAL_MS,
    }).nextState;
  }

  assert.equal(state.history.length, MAX_EVOLUTION_HISTORY);
  assert.ok(state.overallLevel >= computeLevelFromXp(Math.floor(state.totalXp / 3)));

  const yaml = generateDailyUpgradeWorkflowYaml();
  assert.ok(yaml.includes("cron: '0 0 * * *'"));
  assert.ok(yaml.includes('npm run build'));
  assert.ok(yaml.includes('npm run lint'));
});
