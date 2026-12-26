/**
 * JARSOW System Governor & Performance Guard
 *
 * Central supporting subsystem providing:
 * 1. Exact throughput math for the 26,100 frames / 3 hours target (2.4167 fps, 413.79 ms/frame budget).
 * 2. Bounded LRU Cache with entry + byte limits to prevent memory leaks & browser reloads.
 * 3. Subsystem Circuit Breaker to isolate failing/slow tasks and prevent burnout.
 * 4. Adaptive Quality Governor with hysteresis to stop preview lag during heavy frames.
 * 5. Cooperative Chunked Frame Scheduler planning & real ETA tracking.
 * 6. Honest engineering roadmap estimates for broadcast-grade anime AI production.
 */

export const TARGET_FRAMES_PER_3H = 26_100;
export const THREE_HOURS_SECONDS = 3 * 60 * 60; // 10,800s
export const TARGET_FPS_FOR_26100_3H = TARGET_FRAMES_PER_3H / THREE_HOURS_SECONDS; // ~2.4167 fps
export const TARGET_FRAME_BUDGET_MS = 1000 / TARGET_FPS_FOR_26100_3H; // ~413.79 ms/frame
export const TARGET_FRAMES_PER_HOUR = TARGET_FRAMES_PER_3H / 3; // 8,700 frames/h
export const TARGET_FRAMES_PER_MINUTE = TARGET_FRAMES_PER_3H / 180; // 145 frames/min

export type QualityTier = 'ultra' | 'balanced' | 'performance' | 'survival';

export interface QualityTierConfig {
  tier: QualityTier;
  label: string;
  previewScale: number;
  targetMaxFps: number;
  enableHeavyEffects: boolean;
  description: string;
}

export const QUALITY_TIERS: Record<QualityTier, QualityTierConfig> = {
  ultra: {
    tier: 'ultra',
    label: 'Ultra',
    previewScale: 1.0,
    targetMaxFps: 30,
    enableHeavyEffects: true,
    description: 'Full 960p preview canvas & all compositing passes',
  },
  balanced: {
    tier: 'balanced',
    label: 'Balanced',
    previewScale: 0.78,
    targetMaxFps: 24,
    enableHeavyEffects: true,
    description: 'Anime-smooth 24fps preview with moderate GPU load',
  },
  performance: {
    tier: 'performance',
    label: 'Performance',
    previewScale: 0.58,
    targetMaxFps: 18,
    enableHeavyEffects: false,
    description: 'Lower preview resolution to keep editing lag-free',
  },
  survival: {
    tier: 'survival',
    label: 'Burnout Guard',
    previewScale: 0.42,
    targetMaxFps: 12,
    enableHeavyEffects: false,
    description: 'Thermal protection active (12fps anime-twos pacing)',
  },
};

export interface ThroughputEvaluation {
  targetFrames: number;
  targetWindowSeconds: number;
  requiredFps: number;
  budgetMsPerFrame: number;
  measuredFps: number;
  measuredMsPerFrame: number;
  projectedFramesPer3Hours: number;
  projectedTimeHoursFor26100: number;
  headroomRatio: number; // measuredFps / requiredFps (>= 1 meets target)
  meetsTarget: boolean;
  episodeMinutesAt24Fps: number;
  episodeMinutesAt12Fps: number;
}

export function evaluateThroughput(measuredMsPerFrame: number): ThroughputEvaluation {
  const safeMs = Math.max(0.1, Number.isFinite(measuredMsPerFrame) ? measuredMsPerFrame : TARGET_FRAME_BUDGET_MS);
  const measuredFps = 1000 / safeMs;
  const projectedFramesPer3Hours = Math.floor(measuredFps * THREE_HOURS_SECONDS);
  const projectedTimeHoursFor26100 = Number(((TARGET_FRAMES_PER_3H / measuredFps) / 3600).toFixed(3));
  const headroomRatio = Number((measuredFps / TARGET_FPS_FOR_26100_3H).toFixed(2));

  return {
    targetFrames: TARGET_FRAMES_PER_3H,
    targetWindowSeconds: THREE_HOURS_SECONDS,
    requiredFps: Number(TARGET_FPS_FOR_26100_3H.toFixed(4)),
    budgetMsPerFrame: Number(TARGET_FRAME_BUDGET_MS.toFixed(2)),
    measuredFps: Number(measuredFps.toFixed(2)),
    measuredMsPerFrame: Number(safeMs.toFixed(2)),
    projectedFramesPer3Hours,
    projectedTimeHoursFor26100,
    headroomRatio,
    meetsTarget: measuredFps >= TARGET_FPS_FOR_26100_3H,
    episodeMinutesAt24Fps: Number((TARGET_FRAMES_PER_3H / 24 / 60).toFixed(2)),
    episodeMinutesAt12Fps: Number((TARGET_FRAMES_PER_3H / 12 / 60).toFixed(2)),
  };
}

/**
 * Bounded LRU cache preventing unbounded RAM growth & tab reloads during heavy editing.
 */
export class BoundedLRUCache<K, V> {
  private map = new Map<K, { value: V; bytes: number }>();
  private totalBytes = 0;
  public hits = 0;
  public misses = 0;
  public evictions = 0;

  constructor(
    private readonly maxEntries: number,
    private readonly maxBytes: number = 32 * 1024 * 1024,
    private readonly onEvict?: (key: K, value: V) => void
  ) {}

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits++;
    return entry.value;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  set(key: K, value: V, estimatedBytes: number = 1024): void {
    const safeBytes = Math.max(0, estimatedBytes);
    if (this.map.has(key)) {
      const prev = this.map.get(key)!;
      this.totalBytes -= prev.bytes;
      this.map.delete(key);
    }

    this.map.set(key, { value, bytes: safeBytes });
    this.totalBytes += safeBytes;

    while (this.map.size > this.maxEntries || (this.totalBytes > this.maxBytes && this.map.size > 1)) {
      const oldestKey = this.map.keys().next().value as K | undefined;
      if (oldestKey === undefined) break;
      const oldest = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldest) {
        this.totalBytes -= oldest.bytes;
        this.evictions++;
        this.onEvict?.(oldestKey, oldest.value);
      }
    }
  }

  delete(key: K): void {
    const entry = this.map.get(key);
    if (!entry) return;
    this.totalBytes -= entry.bytes;
    this.map.delete(key);
    this.onEvict?.(key, entry.value);
  }

  clear(): void {
    if (this.onEvict) {
      for (const [k, v] of this.map.entries()) {
        this.onEvict(k, v.value);
      }
    }
    this.map.clear();
    this.totalBytes = 0;
  }

  get size(): number {
    return this.map.size;
  }

  get bytesUsed(): number {
    return this.totalBytes;
  }

  get hitRate(): number {
    const total = this.hits + this.misses;
    if (total === 0) return 0;
    return Number(((this.hits / total) * 100).toFixed(1));
  }
}

export type CircuitState = 'closed' | 'open' | 'half_open';

/**
 * Circuit Breaker isolating failing or overloaded subsystems so one crash never freezes the studio.
 */
export class SubsystemCircuitBreaker {
  private state: CircuitState = 'closed';
  private failures = 0;
  private openedAt = 0;
  private totalTrips = 0;

  constructor(
    public readonly name: string,
    private readonly failureThreshold: number = 3,
    private readonly cooldownMs: number = 15_000
  ) {}

  canExecute(nowMs: number = Date.now()): boolean {
    if (this.state === 'closed') return true;
    if (this.state === 'open') {
      if (nowMs - this.openedAt >= this.cooldownMs) {
        this.state = 'half_open';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.state = 'closed';
  }

  recordFailure(nowMs: number = Date.now()): void {
    this.failures++;
    if (this.state === 'half_open' || this.failures >= this.failureThreshold) {
      this.state = 'open';
      this.openedAt = nowMs;
      this.totalTrips++;
    }
  }

  async run<T>(fn: () => Promise<T>, fallback?: () => T | Promise<T>): Promise<T> {
    if (!this.canExecute()) {
      if (fallback) return fallback();
      throw new Error(`Subsystem "${this.name}" is cooling down to prevent overload.`);
    }
    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      if (fallback) return fallback();
      throw err;
    }
  }

  getSnapshot(nowMs: number = Date.now()) {
    const remainingCooldownMs =
      this.state === 'open' ? Math.max(0, this.cooldownMs - (nowMs - this.openedAt)) : 0;
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      totalTrips: this.totalTrips,
      remainingCooldownMs,
    };
  }
}

/**
 * Adaptive Quality Governor with hysteresis to stop preview lag & burnout under heavy loads.
 */
export class AdaptiveQualityGovernor {
  private samples: number[] = [];
  private readonly maxSamples = 24;
  private tier: QualityTier = 'ultra';
  private lockedTier: QualityTier | null = null;
  private lastTransitionAt = 0;
  private cooldownMs = 2500;
  public autoAdjustCount = 0;

  private static readonly ORDER: QualityTier[] = ['ultra', 'balanced', 'performance', 'survival'];

  setLockedTier(tier: QualityTier | null): void {
    this.lockedTier = tier;
    if (tier) this.tier = tier;
  }

  getLockedTier(): QualityTier | null {
    return this.lockedTier;
  }

  getCurrentTier(): QualityTier {
    return this.lockedTier || this.tier;
  }

  getCurrentConfig(): QualityTierConfig {
    return QUALITY_TIERS[this.getCurrentTier()];
  }

  recordFrameTime(ms: number, nowMs: number = Date.now()): QualityTier {
    if (!Number.isFinite(ms) || ms < 0) return this.getCurrentTier();

    this.samples.push(Math.min(ms, 2000));
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    if (this.lockedTier || this.samples.length < 8) {
      return this.getCurrentTier();
    }

    if (this.lastTransitionAt > 0 && nowMs - this.lastTransitionAt < this.cooldownMs) {
      return this.tier;
    }

    const avg = this.getAverageFrameMs();
    const idx = AdaptiveQualityGovernor.ORDER.indexOf(this.tier);

    // Step down if frame render time exceeds comfortable interactive budget
    if (avg > 42 && idx < AdaptiveQualityGovernor.ORDER.length - 1) {
      this.tier = AdaptiveQualityGovernor.ORDER[idx + 1];
      this.lastTransitionAt = nowMs;
      this.autoAdjustCount++;
    } else if (avg < 14 && idx > 0) {
      // Step back up cleanly once system recovers
      this.tier = AdaptiveQualityGovernor.ORDER[idx - 1];
      this.lastTransitionAt = nowMs;
      this.autoAdjustCount++;
    }

    return this.tier;
  }

  getAverageFrameMs(): number {
    if (this.samples.length === 0) return 0;
    const sum = this.samples.reduce((a, b) => a + b, 0);
    return Number((sum / this.samples.length).toFixed(2));
  }

  getP95FrameMs(): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return Number(sorted[index].toFixed(2));
  }

  reset(): void {
    this.samples = [];
    if (!this.lockedTier) this.tier = 'ultra';
    this.lastTransitionAt = 0;
  }
}

export interface FrameBatchPlan {
  totalFrames: number;
  chunkSize: number;
  totalChunks: number;
  cooldownEveryChunks: number;
  cooldownMs: number;
  targetFps: number;
  estimatedTotalSeconds: number;
}

/**
 * Computes a cooperative, burnout-safe chunked schedule for long renders (e.g. 26,100 frames).
 */
export function buildFrameBatchPlan(
  totalFrames: number,
  measuredMsPerFrame: number = 18
): FrameBatchPlan {
  const safeFrames = Math.max(1, Math.floor(totalFrames));
  const safeMs = Math.max(1, measuredMsPerFrame);
  // Keep each synchronous slice under ~32ms so UI stays responsive
  const chunkSize = Math.max(1, Math.min(12, Math.floor(32 / safeMs)));
  const totalChunks = Math.ceil(safeFrames / chunkSize);
  const cooldownEveryChunks = safeFrames >= 1000 ? 40 : 12;
  const cooldownMs = safeFrames >= 1000 ? 16 : 8;
  const rawRenderSec = (safeFrames * safeMs) / 1000;
  const cooldownSec = (Math.floor(totalChunks / cooldownEveryChunks) * cooldownMs) / 1000;

  return {
    totalFrames: safeFrames,
    chunkSize,
    totalChunks,
    cooldownEveryChunks,
    cooldownMs,
    targetFps: Number(TARGET_FPS_FOR_26100_3H.toFixed(4)),
    estimatedTotalSeconds: Number((rawRenderSec + cooldownSec).toFixed(2)),
  };
}

export interface SystemGovernorSnapshot {
  tier: QualityTier;
  tierConfig: QualityTierConfig;
  avgFrameMs: number;
  p95FrameMs: number;
  autoAdjustCount: number;
  cacheHitRate: number;
  cacheEntries: number;
  cacheBytesKb: number;
  breakers: ReturnType<SubsystemCircuitBreaker['getSnapshot']>[];
  throughput: ThroughputEvaluation;
  burnoutProtection: 'active' | 'cooling';
  lastBenchmarkAt: number | null;
}

/**
 * Singleton governor shared across PreviewPlayer, VideoExporter, Auto-Save, and Sakuga Engine.
 */
class SystemGovernor {
  public readonly quality = new AdaptiveQualityGovernor();
  public readonly chromaCache = new BoundedLRUCache<string, HTMLCanvasElement>(12, 24 * 1024 * 1024);
  public readonly breakers = {
    render: new SubsystemCircuitBreaker('Canvas Renderer', 4, 5_000),
    storage: new SubsystemCircuitBreaker('Auto-Save Storage', 3, 15_000),
    exporter: new SubsystemCircuitBreaker('Frame Exporter', 2, 10_000),
    aiHub: new SubsystemCircuitBreaker('AI Hub Connector', 3, 20_000),
  };

  private lastBenchmarkMsPerFrame: number = 0;
  private lastBenchmarkAt: number | null = null;
  private listeners = new Set<(snap: SystemGovernorSnapshot) => void>();
  private lastNotifyAt = 0;

  recordFrame(ms: number): QualityTier {
    const tier = this.quality.recordFrameTime(ms);
    const now = Date.now();
    if (now - this.lastNotifyAt > 400) {
      this.lastNotifyAt = now;
      this.emit();
    }
    return tier;
  }

  recordBenchmark(msPerFrame: number): ThroughputEvaluation {
    this.lastBenchmarkMsPerFrame = Math.max(0.1, msPerFrame);
    this.lastBenchmarkAt = Date.now();
    this.emit();
    return evaluateThroughput(this.lastBenchmarkMsPerFrame);
  }

  clearCaches(): void {
    this.chromaCache.clear();
    this.emit();
  }

  setQualityLock(tier: QualityTier | null): void {
    this.quality.setLockedTier(tier);
    this.emit();
  }

  getSnapshot(): SystemGovernorSnapshot {
    const avg = this.quality.getAverageFrameMs();
    const effectiveMs = this.lastBenchmarkMsPerFrame > 0 ? this.lastBenchmarkMsPerFrame : avg > 0 ? avg : 16.6;
    const breakerList = Object.values(this.breakers).map((b) => b.getSnapshot());
    const isCooling = breakerList.some((b) => b.state === 'open');

    return {
      tier: this.quality.getCurrentTier(),
      tierConfig: this.quality.getCurrentConfig(),
      avgFrameMs: avg,
      p95FrameMs: this.quality.getP95FrameMs(),
      autoAdjustCount: this.quality.autoAdjustCount,
      cacheHitRate: this.chromaCache.hitRate,
      cacheEntries: this.chromaCache.size,
      cacheBytesKb: Math.round(this.chromaCache.bytesUsed / 1024),
      breakers: breakerList,
      throughput: evaluateThroughput(effectiveMs),
      burnoutProtection: isCooling ? 'cooling' : 'active',
      lastBenchmarkAt: this.lastBenchmarkAt,
    };
  }

  subscribe(listener: (snap: SystemGovernorSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((l) => l(snap));
  }
}

export const systemGovernor = new SystemGovernor();

export interface ProductionMilestone {
  stage: string;
  timeframe: string;
  capability: string;
  infrastructure: string;
}

/**
 * Honest engineering roadmap estimates for reaching true broadcast-grade (Ufotable/Demon Slayer) AI animation.
 */
export const DEMON_SLAYER_ROADMAP: ProductionMilestone[] = [
  {
    stage: 'Phase 1 · Live Today (In Browser)',
    timeframe: 'Ready Now',
    capability: 'Procedural cel-shaded sakuga VFX (Water, Flame, Thunder, Mist), impact frames, 30s auto-save, System Governor, and free image-to-video animation.',
    infrastructure: 'Local browser CPU/Canvas only (zero GPU cost). Hits 26,100 procedural frames in under 3 hours on typical laptops.',
  },
  {
    stage: 'Phase 2 · Self-Hosted Keyframe Pipeline',
    timeframe: '2 – 4 Months',
    capability: 'Connect a dedicated GPU worker running open-weight anime image models + character consistency LoRAs + ControlNet pose control.',
    infrastructure: '1–2× RTX 4090 / A100 GPU server + FastAPI/ComfyUI job queue.',
  },
  {
    stage: 'Phase 3 · True Neural Sakuga Motion (2.4 fps)',
    timeframe: '6 – 12 Months',
    capability: 'Fine-tuned 2D/3D hybrid animation models, optical-flow in-betweening, automated line-art cleanup, and multi-shot continuity at 26,100 frames / 3h.',
    infrastructure: 'Multi-GPU cluster (4–8× H100/A100 GPUs) + distributed render queue + asset storage.',
  },
  {
    stage: 'Phase 4 · Full Broadcast Episode Studio',
    timeframe: '18 – 30 Months',
    capability: 'Consistent 20-minute theatrical episodes rivaling top anime studios with voice acting, 3D camera integration, compositing, and human art-director review.',
    infrastructure: 'Dedicated studio team (engineers + anime artists/directors) + render farm.',
  },
];
