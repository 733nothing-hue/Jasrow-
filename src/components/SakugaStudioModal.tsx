import React, { useState, useEffect } from 'react';
import {
  X,
  Flame,
  Droplets,
  Zap,
  Moon,
  Gauge,
  ShieldCheck,
  Clock,
  Copy,
  Check,
  Play,
  Trash2,
  Plus,
  Activity,
} from 'lucide-react';
import { Project, VideoClip } from '../types/video';
import {
  buildSakugaPrompt,
  buildSakugaTrailerProject,
  SAKUGA_PRESET_LIST,
  SakugaStyleId,
} from '../core/sakugaArtistSystem';
import {
  DEMON_SLAYER_ROADMAP,
  QUALITY_TIERS,
  QualityTier,
  systemGovernor,
  SystemGovernorSnapshot,
  TARGET_FRAMES_PER_3H,
  TARGET_FPS_FOR_26100_3H,
} from '../core/systemGovernor';
import { runThroughputBenchmark } from '../engine/videoExporter';

interface SakugaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  onUpdateProject: (partial: Partial<Project>) => void;
  onLoadProject: (next: Project) => void;
}

const STYLE_ICONS: Record<SakugaStyleId, React.ReactNode> = {
  water_slash: <Droplets className="w-4 h-4 text-sky-400" />,
  flame_arc: <Flame className="w-4 h-4 text-orange-400" />,
  thunder_flash: <Zap className="w-4 h-4 text-amber-300" />,
  mist_veil: <Moon className="w-4 h-4 text-violet-300" />,
};

export const SakugaStudioModal: React.FC<SakugaStudioModalProps> = ({
  isOpen,
  onClose,
  project,
  onUpdateProject,
  onLoadProject,
}) => {
  const [tab, setTab] = useState<'artist' | 'governor' | 'roadmap'>('artist');
  const [snap, setSnap] = useState<SystemGovernorSnapshot>(() => systemGovernor.getSnapshot());
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lockedTier, setLockedTier] = useState<QualityTier | 'auto'>(
    () => systemGovernor.quality.getLockedTier() || 'auto'
  );

  useEffect(() => {
    if (!isOpen) return;
    setSnap(systemGovernor.getSnapshot());
    const unsub = systemGovernor.subscribe((next) => setSnap(next));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleBuildTrailer = () => {
    const trailer = buildSakugaTrailerProject({
      duration: 60,
      aspectRatio: project.aspectRatio,
      fps: 24,
    });
    onLoadProject(trailer);
    onClose();
  };

  const handleAddShot = (styleId: SakugaStyleId) => {
    const preset = SAKUGA_PRESET_LIST.find((p) => p.id === styleId)!;
    const newClip: VideoClip = {
      id: `sakuga_${Date.now()}`,
      name: `Sakuga · ${preset.name}`,
      startTime: project.currentTime,
      duration: 5,
      layer: 'video',
      prompt: buildSakugaPrompt(styleId, preset.description, project.aspectRatio),
      generatorType: preset.generatorType,
      style: 'anime_manga',
      speed: 1.25,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [
        { time: 0, transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
        { time: 5, transform: { x: 0, y: 0, scale: 1.12, rotation: 0, opacity: 1 } },
      ],
      transitionIn: { type: 'dissolve', duration: 0.35 },
      transitionOut: { type: 'zoom_blur', duration: 0.45 },
      colorGrade: preset.colorGrade,
      filterSettings: {
        brightness: 1.02,
        contrast: 1.18,
        saturation: 1.28,
        blur: 0,
        hueRotate: 0,
        sepia: 0,
        invert: 0,
        vignette: 0.34,
        filmGrain: 0.08,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.12, smoothness: 0.05 },
      kenBurns: {
        enabled: true,
        startScale: 1,
        endScale: 1.12,
        startPanX: -0.1,
        endPanX: 0.1,
        startPanY: 0,
        endPanY: 0,
      },
      imageAtmosphere: preset.atmosphere,
      imageAtmosphereIntensity: 0.55,
      seed: Math.floor(Math.random() * 99999),
    };

    onUpdateProject({
      videoClips: [...project.videoClips, newClip].sort((a, b) => a.startTime - b.startTime),
      duration: Math.max(project.duration, newClip.startTime + newClip.duration),
      selectedClipId: newClip.id,
      selectedLayer: 'video',
    });
    onClose();
  };

  const handleCopyPrompt = (styleId: SakugaStyleId) => {
    const prompt = buildSakugaPrompt(styleId, '', project.aspectRatio);
    navigator.clipboard?.writeText(prompt).catch(() => {});
    setCopiedId(styleId);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleRunBenchmark = async () => {
    if (isBenchmarking) return;
    setIsBenchmarking(true);
    setBenchError(null);
    try {
      await runThroughputBenchmark({ width: 960, height: 540, sampleFrames: 36 });
      setSnap(systemGovernor.getSnapshot());
    } catch (err: unknown) {
      setBenchError(err instanceof Error ? err.message : 'Benchmark failed');
    } finally {
      setIsBenchmarking(false);
    }
  };

  const handleQualityChange = (val: QualityTier | 'auto') => {
    setLockedTier(val);
    systemGovernor.setQualityLock(val === 'auto' ? null : val);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
      <div className="w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[86vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/95">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-600 via-indigo-600 to-orange-500 flex items-center justify-center text-white">
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Sakuga Artist System & Speed Governor</h3>
              <p className="text-xs text-neutral-400">
                Cel-shaded elemental anime VFX · 26,100 frames/3h throughput guard · Burnout protection
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-6 pt-2 border-b border-neutral-800 bg-neutral-950/60 text-xs">
          <button
            onClick={() => setTab('artist')}
            className={`pb-2.5 px-3 font-semibold border-b-2 transition-colors ${
              tab === 'artist' ? 'border-orange-500 text-white' : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Sakuga Artist Styles
          </button>
          <button
            onClick={() => setTab('governor')}
            className={`pb-2.5 px-3 font-semibold border-b-2 transition-colors ${
              tab === 'governor' ? 'border-emerald-500 text-white' : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Speed Governor & 26,100 Target
          </button>
          <button
            onClick={() => setTab('roadmap')}
            className={`pb-2.5 px-3 font-semibold border-b-2 transition-colors ${
              tab === 'roadmap' ? 'border-sky-500 text-white' : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Time Needed & Roadmap
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {tab === 'artist' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-neutral-950 border border-neutral-800">
                <div className="space-y-1 max-w-xl">
                  <div className="text-sm font-bold text-white">Blade of Dawn · 60s Sakuga Anime Trailer</div>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Builds a complete 11-shot cel-shaded action sequence (Wisteria Mist → Tidal Wave Slash → Thunder Flash → Blazing Sun Arc) with monochrome impact frames, letterbox framing, and synced drums at 24fps. Runs locally with procedural VFX — attach free AI artwork per shot in Images for extra character detail.
                  </p>
                </div>
                <button
                  onClick={handleBuildTrailer}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-orange-600 to-rose-600 hover:from-orange-500 hover:to-rose-500 rounded-lg shadow transition-all whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Generate 60s Sakuga Trailer</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {SAKUGA_PRESET_LIST.map((preset) => (
                  <div
                    key={preset.id}
                    className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 transition-colors flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center">
                          {STYLE_ICONS[preset.id]}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">{preset.name}</div>
                          <div className="text-[11px] text-neutral-500">
                            {preset.japaneseMotif} · {preset.recommendedFps}fps · Impact every {preset.impactFrameCadenceSec}s
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded-full border border-neutral-700" style={{ backgroundColor: preset.palette.primary }} />
                        <span className="w-3 h-3 rounded-full border border-neutral-700" style={{ backgroundColor: preset.palette.secondary }} />
                        <span className="w-3 h-3 rounded-full border border-neutral-700" style={{ backgroundColor: preset.palette.accent }} />
                      </div>
                    </div>

                    <p className="text-[11px] text-neutral-400 leading-relaxed">{preset.description}</p>

                    <div className="flex items-center gap-2 mt-auto pt-1">
                      <button
                        onClick={() => handleAddShot(preset.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add 5s Shot</span>
                      </button>
                      <button
                        onClick={() => handleCopyPrompt(preset.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg transition-colors"
                      >
                        {copiedId === preset.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === preset.id ? 'Copied Prompt' : 'Copy Art Prompt'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'governor' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">Target Speed</div>
                  <div className="text-base font-bold font-mono text-white mt-1">
                    {TARGET_FPS_FOR_26100_3H.toFixed(2)} FPS
                  </div>
                  <div className="text-[10px] text-neutral-500 mt-0.5">
                    {TARGET_FRAMES_PER_3H.toLocaleString()} frames / 3 hrs
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">Measured Speed</div>
                  <div className={`text-base font-bold font-mono mt-1 ${snap.throughput.meetsTarget ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {snap.throughput.measuredFps.toFixed(1)} FPS
                  </div>
                  <div className="text-[10px] text-neutral-500 mt-0.5">
                    {snap.throughput.measuredMsPerFrame.toFixed(1)} ms/frame · {snap.throughput.headroomRatio}× target
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">Projected 3h Output</div>
                  <div className="text-base font-bold font-mono text-sky-400 mt-1">
                    {snap.throughput.projectedFramesPer3Hours.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-neutral-500 mt-0.5">
                    {snap.throughput.projectedTimeHoursFor26100}h for 26,100 frames
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">LRU Layer Cache</div>
                  <div className="text-base font-bold font-mono text-white mt-1">
                    {snap.cacheHitRate}% hit
                  </div>
                  <div className="text-[10px] text-neutral-500 mt-0.5">
                    {snap.cacheEntries} items · {snap.cacheBytesKb} KB used
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-neutral-950 border border-neutral-800">
                <div className="flex items-center gap-3">
                  <Activity className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">Real Procedural Frame Benchmark (960×540 Sakuga)</div>
                    <div className="text-[11px] text-neutral-400">
                      Measures actual frames/sec on your device (36 Water Slash frames with cel glow, rain, and grain).
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRunBenchmark}
                    disabled={isBenchmarking}
                    className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg disabled:opacity-50 transition-colors"
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>{isBenchmarking ? 'Benchmarking...' : 'Run Benchmark'}</span>
                  </button>
                  <button
                    onClick={() => systemGovernor.clearCaches()}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg transition-colors"
                    title="Release cached chroma-key buffers to free memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Cache</span>
                  </button>
                </div>
              </div>
              {benchError && (
                <div className="text-xs text-rose-400 px-1">{benchError}</div>
              )}

              {/* Adaptive Quality Control */}
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Burnout & Lag Protection Mode</span>
                  </div>
                  <span className="text-[11px] font-mono text-neutral-400">
                    Active: {QUALITY_TIERS[snap.tier].label} · Auto-shifts: {snap.autoAdjustCount}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(['auto', 'ultra', 'balanced', 'performance', 'survival'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => handleQualityChange(mode)}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors capitalize ${
                        lockedTier === mode
                          ? 'bg-emerald-600/20 border-emerald-500/60 text-emerald-200'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {mode === 'survival' ? 'Burnout Guard' : mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Circuit Breakers */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                {snap.breakers.map((b) => (
                  <div key={b.name} className="p-3 rounded-lg bg-neutral-950 border border-neutral-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-neutral-200 truncate">{b.name}</span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          b.state === 'closed'
                            ? 'bg-emerald-400'
                            : b.state === 'half_open'
                            ? 'bg-amber-400'
                            : 'bg-rose-400'
                        }`}
                      />
                    </div>
                    <div className="text-[10px] font-mono text-neutral-500 mt-1">
                      State: {b.state} · Trips: {b.totalTrips}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'roadmap' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-300 leading-relaxed">
                <strong className="text-white">Honest engineering note:</strong> Procedural Canvas rendering hits 26,100 frames in under 3 hours today (18 min at 24fps, or 36 min at 12fps anime “on twos”). True hand-drawn broadcast neural animation matching top studios like Ufotable requires dedicated GPU workers, custom character models, and an art-direction pipeline — a browser alone cannot run those weights.
              </div>
              {DEMON_SLAYER_ROADMAP.map((step) => (
                <div key={step.stage} className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-white">{step.stage}</span>
                    <span className="flex items-center gap-1 text-[11px] font-mono text-sky-300 shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>{step.timeframe}</span>
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300 leading-relaxed">{step.capability}</p>
                  <p className="text-[11px] text-neutral-500">{step.infrastructure}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
