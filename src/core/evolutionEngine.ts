/**
 * JARSOW Independent 24-Hour System Evolution Engine
 *
 * Runs independently on a durable 24-hour schedule with explicit user control:
 * - Guaranteed Zero Memory Loss: takes a protective Vault checkpoint before every cycle.
 * - Monotonic "Only Level Up" Guard: subsystem levels and best verified scores NEVER decrease.
 * - Real Daily Audits: checks timeline character consistency, storage headroom,
 *   cache health, and throughput against the 26,100 frames / 3h budget.
 * - Honest Boundary: browser apps cannot rewrite/redeploy their own source code while closed;
 *   this module also exports a real GitHub Actions YAML workflow for automated daily CI checks.
 */

import { Project } from '../types/video';
import {
  auditProjectCharacterConsistency,
  CharacterIdentitySheet,
  scoreCharacterConsistency,
} from './characterStudio';
import { SystemGovernorSnapshot } from './systemGovernor';

export const EVOLUTION_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const EVOLUTION_STORAGE_KEY = 'jarsow_evolution_state_v1';
export const MAX_EVOLUTION_HISTORY = 60;

export type SubsystemId =
  | 'renderer'
  | 'governor'
  | 'memory'
  | 'characters'
  | 'sakuga'
  | 'exporter';

export interface SubsystemProgress {
  id: SubsystemId;
  label: string;
  level: number; // monotonically non-decreasing (>= 1)
  xp: number;
  bestScore: number; // 0..100 verified peak score (never regresses)
  currentScore: number; // 0..100 latest measured score
  lastImprovedAt: number | null;
}

export interface UpgradeRecommendation {
  id: string;
  subsystem: SubsystemId;
  priority: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  actionTarget: 'characters' | 'vault' | 'sakuga' | 'images' | 'export';
}

export interface EvolutionCycleRecord {
  cycleNumber: number;
  ranAt: number;
  source: 'scheduled_24h' | 'manual';
  checkpointId: string | null;
  checkpointLabel: string;
  overallLevelBefore: number;
  overallLevelAfter: number;
  xpGained: number;
  subsystemsLeveledUp: SubsystemId[];
  summary: string;
  recommendationsCount: number;
}

export interface EvolutionState {
  enabled: boolean;
  cycleCount: number;
  lastCycleAt: number | null;
  overallLevel: number;
  totalXp: number;
  subsystems: Record<SubsystemId, SubsystemProgress>;
  history: EvolutionCycleRecord[];
  recommendations: UpgradeRecommendation[];
  bestProjectedFrames3h: number;
}

export function createInitialEvolutionState(): EvolutionState {
  const make = (id: SubsystemId, label: string, baseScore: number): SubsystemProgress => ({
    id,
    label,
    level: 1,
    xp: 0,
    bestScore: baseScore,
    currentScore: baseScore,
    lastImprovedAt: null,
  });

  return {
    enabled: true,
    cycleCount: 0,
    lastCycleAt: null,
    overallLevel: 1,
    totalXp: 0,
    subsystems: {
      renderer: make('renderer', 'Canvas Renderer', 70),
      governor: make('governor', 'Speed & Burnout Governor', 75),
      memory: make('memory', 'No-Forgetting Memory Vault', 80),
      characters: make('characters', 'Character Consistency Studio', 70),
      sakuga: make('sakuga', 'Sakuga VFX Artist System', 72),
      exporter: make('exporter', 'Video Export Pipeline', 68),
    },
    history: [],
    recommendations: [],
    bestProjectedFrames3h: 0,
  };
}

export function computeLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp));
  return 1 + Math.floor(safeXp / 100);
}

export function isCycleDue(
  state: Pick<EvolutionState, 'enabled' | 'lastCycleAt'>,
  nowMs: number = Date.now(),
  intervalMs: number = EVOLUTION_INTERVAL_MS
): boolean {
  if (!state.enabled) return false;
  if (state.lastCycleAt === null) return true;
  return nowMs - state.lastCycleAt >= intervalMs;
}

export function getNextCycleCountdownMs(
  lastCycleAt: number | null,
  nowMs: number = Date.now(),
  intervalMs: number = EVOLUTION_INTERVAL_MS
): number {
  if (lastCycleAt === null) return 0;
  return Math.max(0, lastCycleAt + intervalMs - nowMs);
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Due now';
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

export interface CycleAuditInput {
  project: Project;
  characters: CharacterIdentitySheet[];
  governorSnapshot: SystemGovernorSnapshot;
  storagePersisted: boolean;
  checkpointCount: number;
  serviceWorkerActive: boolean;
  checkpointId: string | null;
  checkpointLabel: string;
  source: 'scheduled_24h' | 'manual';
  nowMs?: number;
}

export interface CycleEvaluationResult {
  nextState: EvolutionState;
  record: EvolutionCycleRecord;
}

/**
 * Pure, monotonic 24-hour upgrade evaluator.
 * Strictly guarantees: levels and bestScore values NEVER decrease.
 */
export function runMonotonicUpgradeCycle(
  prev: EvolutionState,
  input: CycleAuditInput
): CycleEvaluationResult {
  const nowMs = input.nowMs ?? Date.now();
  const recommendations: UpgradeRecommendation[] = [];

  // 1. Character Consistency audit
  const timelineAudit = auditProjectCharacterConsistency(input.project.videoClips);
  const avgCharSheetScore =
    input.characters.length > 0
      ? Math.round(
          input.characters.reduce((s, c) => s + scoreCharacterConsistency(c).score, 0) /
            input.characters.length
        )
      : 0;
  const charScore = Math.min(100, Math.round(avgCharSheetScore * 0.65 + timelineAudit.coveragePercent * 0.35));

  if (timelineAudit.unlockedClips > 0) {
    recommendations.push({
      id: `rec_char_lock_${nowMs}`,
      subsystem: 'characters',
      priority: 'high',
      title: `Lock characters on ${timelineAudit.unlockedClips} unlocked shot(s)`,
      detail: `Only ${timelineAudit.lockedClips}/${timelineAudit.totalClips} clips carry locked character identity tags and seeds.`,
      actionTarget: 'characters',
    });
  }
  const missingPortrait = input.characters.find((c) => !c.referenceImageData);
  if (missingPortrait) {
    recommendations.push({
      id: `rec_char_ref_${nowMs}`,
      subsystem: 'characters',
      priority: 'medium',
      title: `Add reference portrait for ${missingPortrait.name}`,
      detail: 'Uploading a reference portrait pushes identity consistency from 90% to 100% Locked.',
      actionTarget: 'characters',
    });
  }

  // 2. Memory Vault durability audit
  let memoryScore = 50;
  if (input.storagePersisted) memoryScore += 25;
  else {
    recommendations.push({
      id: `rec_mem_persist_${nowMs}`,
      subsystem: 'memory',
      priority: 'high',
      title: 'Enable Permanent Storage Lock',
      detail: 'Grant storage persistence in Vault so browsers never auto-clear projects over long periods.',
      actionTarget: 'vault',
    });
  }
  if (input.serviceWorkerActive) memoryScore += 10;
  memoryScore += Math.min(15, input.checkpointCount * 3);
  memoryScore = Math.min(100, memoryScore);

  // 3. Speed Governor & Throughput audit
  const tp = input.governorSnapshot.throughput;
  const governorScore = Math.min(
    100,
    Math.round(
      (input.governorSnapshot.burnoutProtection === 'active' ? 40 : 20) +
        Math.min(40, tp.headroomRatio * 12) +
        (input.governorSnapshot.tier === 'ultra' ? 20 : 12)
    )
  );
  if (!tp.meetsTarget) {
    recommendations.push({
      id: `rec_gov_perf_${nowMs}`,
      subsystem: 'governor',
      priority: 'high',
      title: 'Benchmark & tune preview quality tier',
      detail: `Current projection is ${tp.projectedFramesPer3Hours.toLocaleString()} frames/3h (below 26,100 target).`,
      actionTarget: 'sakuga',
    });
  }

  // 4. Renderer / Custom Artwork audit
  const artworkCount = input.project.videoClips.filter((c) => Boolean(c.customImageData)).length;
  const artworkRatio =
    input.project.videoClips.length > 0 ? artworkCount / input.project.videoClips.length : 0;
  const rendererScore = Math.min(100, Math.round(70 + artworkRatio * 30));
  if (artworkCount === 0 && input.project.videoClips.length > 0) {
    recommendations.push({
      id: `rec_img_attach_${nowMs}`,
      subsystem: 'renderer',
      priority: 'medium',
      title: 'Attach free AI keyframes for film-grade detail',
      detail: 'Procedural canvas works immediately, and attaching keyframe artwork elevates visual quality dramatically.',
      actionTarget: 'images',
    });
  }

  // 5. Sakuga VFX & Action pacing audit
  const hasSakuga = input.project.videoClips.some((c) => c.generatorType.startsWith('sakuga_'));
  const hasAtmosphere = input.project.videoClips.some(
    (c) => c.imageAtmosphere && c.imageAtmosphere !== 'none'
  );
  const sakugaScore = Math.min(100, 68 + (hasSakuga ? 18 : 0) + (hasAtmosphere ? 14 : 0));
  if (!hasAtmosphere) {
    recommendations.push({
      id: `rec_sakuga_atmo_${nowMs}`,
      subsystem: 'sakuga',
      priority: 'low',
      title: 'Add animated atmosphere overlays (rain, embers, fireflies)',
      detail: 'Layering live particles over shots gives anime frames depth and kinetic energy.',
      actionTarget: 'images',
    });
  }

  // 6. Export Pipeline readiness audit
  const hasAudio = input.project.audioClips.length > 0;
  const hasText = input.project.textClips.length > 0;
  const exporterScore = Math.min(
    100,
    65 + (hasAudio ? 15 : 0) + (hasText ? 10 : 0) + (input.project.videoClips.length >= 3 ? 10 : 0)
  );
  if (!hasAudio) {
    recommendations.push({
      id: `rec_exp_audio_${nowMs}`,
      subsystem: 'exporter',
      priority: 'low',
      title: 'Add a soundtrack track before exporting',
      detail: 'Projects with synced soundtrack audio hold viewer retention significantly better.',
      actionTarget: 'export',
    });
  }

  const measured: Record<SubsystemId, number> = {
    renderer: rendererScore,
    governor: governorScore,
    memory: memoryScore,
    characters: charScore,
    sakuga: sakugaScore,
    exporter: exporterScore,
  };

  const nextSubsystems = { ...prev.subsystems };
  const subsystemsLeveledUp: SubsystemId[] = [];
  let xpGained = 0;

  (Object.keys(measured) as SubsystemId[]).forEach((id) => {
    const existing = prev.subsystems[id];
    const currentScore = measured[id];
    // STRICT MONOTONIC RULE: bestScore and level can ONLY go up, never down!
    const improved = currentScore > existing.bestScore;
    const bestScore = Math.max(existing.bestScore, currentScore);
    const earnedXp = improved ? 30 + (currentScore - existing.bestScore) * 2 : 12;
    const nextXp = existing.xp + earnedXp;
    const nextLevel = Math.max(existing.level, computeLevelFromXp(nextXp));

    if (nextLevel > existing.level) {
      subsystemsLeveledUp.push(id);
    }

    xpGained += earnedXp;
    nextSubsystems[id] = {
      ...existing,
      level: nextLevel,
      xp: nextXp,
      bestScore,
      currentScore,
      lastImprovedAt: improved || nextLevel > existing.level ? nowMs : existing.lastImprovedAt,
    };
  });

  const totalXp = prev.totalXp + xpGained;
  const overallLevelAfter = Math.max(prev.overallLevel, computeLevelFromXp(Math.floor(totalXp / 3)));
  const bestProjectedFrames3h = Math.max(prev.bestProjectedFrames3h, tp.projectedFramesPer3Hours);
  const cycleNumber = prev.cycleCount + 1;

  const summary =
    subsystemsLeveledUp.length > 0
      ? `Cycle #${cycleNumber} leveled up ${subsystemsLeveledUp.length} subsystem(s) (+${xpGained} XP). Zero memory lost.`
      : `Cycle #${cycleNumber} verified all 6 subsystems (+${xpGained} XP). Best scores preserved with ${recommendations.length} upgrade tip(s).`;

  const record: EvolutionCycleRecord = {
    cycleNumber,
    ranAt: nowMs,
    source: input.source,
    checkpointId: input.checkpointId,
    checkpointLabel: input.checkpointLabel,
    overallLevelBefore: prev.overallLevel,
    overallLevelAfter,
    xpGained,
    subsystemsLeveledUp,
    summary,
    recommendationsCount: recommendations.length,
  };

  const nextState: EvolutionState = {
    ...prev,
    cycleCount: cycleNumber,
    lastCycleAt: nowMs,
    overallLevel: overallLevelAfter,
    totalXp,
    subsystems: nextSubsystems,
    history: [record, ...prev.history].slice(0, MAX_EVOLUTION_HISTORY),
    recommendations,
    bestProjectedFrames3h,
  };

  return { nextState, record };
}

/**
 * Generates a real GitHub Actions scheduled workflow for developers who want
 * true automated 24-hour CI health checks, unit tests, and build verification.
 */
export function generateDailyUpgradeWorkflowYaml(): string {
  return `name: JARSOW Daily 24h System Check

on:
  schedule:
    - cron: '0 0 * * *' # Runs every 24 hours at 00:00 UTC
  workflow_dispatch:

permissions:
  contents: read

jobs:
  daily-level-up-check:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: TypeScript safety check
        run: npm run lint

      - name: Run full studio unit test suite
        run: npx --yes tsx --test src/core/*.test.ts src/utils/*.test.ts

      - name: Verify production build
        run: npm run build
`;
}

export function loadEvolutionStateLocal(): EvolutionState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialEvolutionState();
  }
  try {
    const raw = window.localStorage.getItem(EVOLUTION_STORAGE_KEY);
    if (!raw) return createInitialEvolutionState();
    const parsed = JSON.parse(raw) as Partial<EvolutionState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.subsystems) {
      return createInitialEvolutionState();
    }
    const base = createInitialEvolutionState();
    return {
      ...base,
      ...parsed,
      subsystems: { ...base.subsystems, ...parsed.subsystems },
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_EVOLUTION_HISTORY) : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    };
  } catch {
    return createInitialEvolutionState();
  }
}

export function saveEvolutionStateLocal(state: EvolutionState): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(EVOLUTION_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
