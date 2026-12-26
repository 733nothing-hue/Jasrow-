import React, { useState, useEffect } from 'react';
import {
  X,
  TrendingUp,
  Play,
  ShieldCheck,
  Clock,
  Check,
  Copy,
  Download,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import {
  EvolutionState,
  formatCountdown,
  generateDailyUpgradeWorkflowYaml,
  getNextCycleCountdownMs,
  SubsystemId,
} from '../core/evolutionEngine';

interface EvolutionModalProps {
  isOpen: boolean;
  onClose: () => void;
  state: EvolutionState;
  isRunningCycle: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  onRunCycleNow: () => void;
  onNavigateTarget: (target: 'characters' | 'vault' | 'sakuga' | 'images' | 'export') => void;
  onOpenVault: () => void;
}

const SUBSYSTEM_ORDER: SubsystemId[] = [
  'renderer',
  'governor',
  'memory',
  'characters',
  'sakuga',
  'exporter',
];

export const EvolutionModal: React.FC<EvolutionModalProps> = ({
  isOpen,
  onClose,
  state,
  isRunningCycle,
  onToggleEnabled,
  onRunCycleNow,
  onNavigateTarget,
  onOpenVault,
}) => {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [copiedYaml, setCopiedYaml] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const countdownMs = getNextCycleCountdownMs(state.lastCycleAt, nowTick);
  const countdownText = state.enabled ? formatCountdown(countdownMs) : 'Paused';

  const handleCopyYaml = () => {
    navigator.clipboard?.writeText(generateDailyUpgradeWorkflowYaml()).catch(() => {});
    setCopiedYaml(true);
    window.setTimeout(() => setCopiedYaml(false), 1800);
  };

  const handleDownloadYaml = () => {
    const blob = new Blob([generateDailyUpgradeWorkflowYaml()], {
      type: 'text/yaml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jarsow-daily-upgrade.yml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
      <div className="w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[86vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/95">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-500 via-orange-500 to-emerald-500 flex items-center justify-center text-white">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">24-Hour Daily Upgrade Engine</h3>
              <p className="text-xs text-neutral-400">
                Independent monotonic system monitor · Zero memory loss · Only levels up
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close Daily Upgrade Engine"
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Honest platform boundary note */}
          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-300 leading-relaxed">
            <strong className="text-white">How this stays honest &amp; safe:</strong> Every 24 hours when opened (or on demand), this independent engine saves a protective checkpoint in your Memory Vault, audits all 6 studio subsystems, records verified improvements that never decrease, and lists exact upgrade steps. Because browsers cannot rewrite or redeploy source code while closed, you can also download the automated 24-hour GitHub Actions workflow below for cloud code checks.
          </div>

          {/* Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
              <div className="text-[10px] uppercase tracking-wider text-neutral-500">Studio Level</div>
              <div className="text-2xl font-extrabold font-mono text-amber-300 mt-0.5">
                Lv.{state.overallLevel}
              </div>
              <div className="text-[11px] font-mono text-neutral-400">{state.totalXp} XP total</div>
            </div>

            <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
              <div className="text-[10px] uppercase tracking-wider text-neutral-500">24h Cycles Run</div>
              <div className="text-2xl font-extrabold font-mono text-white mt-0.5">
                {state.cycleCount}
              </div>
              <div className="text-[11px] text-emerald-400">Zero rollbacks</div>
            </div>

            <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
              <div className="text-[10px] uppercase tracking-wider text-neutral-500 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Next 24h Check
              </div>
              <div className="text-lg font-bold font-mono text-sky-300 mt-1">
                {countdownText}
              </div>
              <div className="text-[11px] text-neutral-500">
                {state.lastCycleAt
                  ? `Last: ${new Date(state.lastCycleAt).toLocaleDateString()}`
                  : 'Ready for Cycle #1'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col justify-between gap-2">
              <label className="flex items-center justify-between gap-2 text-xs font-semibold text-neutral-200 cursor-pointer">
                <span>Auto 24h</span>
                <input
                  type="checkbox"
                  checked={state.enabled}
                  onChange={(e) => onToggleEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500 cursor-pointer"
                  aria-label="Enable automatic 24-hour upgrade cycles"
                />
              </label>
              <button
                onClick={onRunCycleNow}
                disabled={isRunningCycle}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>{isRunningCycle ? 'Running...' : 'Run Now'}</span>
              </button>
            </div>
          </div>

          {/* Monotonic Subsystem Levels */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Subsystem Progression (Only Levels Up)
              </span>
              {state.bestProjectedFrames3h > 0 && (
                <span className="text-[11px] font-mono text-neutral-400">
                  Peak: {state.bestProjectedFrames3h.toLocaleString()} frames/3h
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {SUBSYSTEM_ORDER.map((id) => {
                const sub = state.subsystems[id];
                const xpPct = sub.xp % 100;
                return (
                  <div
                    key={sub.id}
                    className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{sub.label}</span>
                      <span className="text-xs font-mono font-bold text-amber-300 shrink-0">
                        Lv.{sub.level}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 rounded-full transition-all"
                        style={{ width: `${Math.max(4, xpPct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                      <span>Peak {sub.bestScore}/100</span>
                      <span>Now {sub.currentScore}/100</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Actionable Daily Upgrade Recommendations */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">
                Actionable Daily Upgrades ({state.recommendations.length})
              </span>
              <button
                onClick={() => {
                  onClose();
                  onOpenVault();
                }}
                className="flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
              >
                <RotateCcw className="w-3 h-3" />
                <span>View Safety Checkpoints</span>
              </button>
            </div>

            {state.recommendations.length === 0 ? (
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-400">
                All audited checks look strong. Run a cycle after editing or wait for the next 24-hour check.
              </div>
            ) : (
              <div className="space-y-1.5">
                {state.recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-neutral-950 border border-neutral-800"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">{rec.title}</div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">{rec.detail}</div>
                    </div>
                    <button
                      onClick={() => {
                        onClose();
                        onNavigateTarget(rec.actionTarget);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-neutral-800 hover:bg-neutral-700 text-white rounded-md shrink-0 transition-colors"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Real External 24h Code Check Workflow */}
          <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-lg">
              <div className="text-xs font-bold text-white">
                External 24-Hour Automated Code Checks (GitHub Actions)
              </div>
              <div className="text-[11px] text-neutral-400">
                For true unattended 24-hour repo verification (tests, lint, and production build at 00:00 UTC), download this workflow into <span className="font-mono text-neutral-300">.github/workflows/jarsow-daily-upgrade.yml</span>.
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCopyYaml}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 rounded-lg"
              >
                {copiedYaml ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedYaml ? 'Copied' : 'Copy YAML'}</span>
              </button>
              <button
                onClick={handleDownloadYaml}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-neutral-200 text-neutral-900 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .yml</span>
              </button>
            </div>
          </div>

          {/* Recent Cycle Log */}
          {state.history.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-white">
                Upgrade History ({state.history.length})
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {state.history.slice(0, 10).map((entry) => (
                  <div
                    key={`${entry.cycleNumber}_${entry.ranAt}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="text-neutral-200 font-medium truncate">{entry.summary}</div>
                      <div className="text-neutral-500 font-mono">
                        {new Date(entry.ranAt).toLocaleString()} · {entry.source === 'scheduled_24h' ? 'Auto 24h' : 'Manual'} · Saved: {entry.checkpointLabel}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-emerald-400 shrink-0">
                      +{entry.xpGained} XP
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
