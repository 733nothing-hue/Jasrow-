import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  Blocks,
  Play,
  Copy,
  Check,
  ExternalLink,
  Layers,
  Zap,
  AlertCircle,
  CheckCircle2,
  Clock,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { AspectRatio, Project, VideoStyle } from '../types/video';
import {
  AIHubRunResponse,
  AIHubStatusResponse,
  AIOrchestrationMode,
  AIProviderId,
  AIProviderResult,
} from '../types/aiHub';
import {
  AI_PROVIDERS,
  AI_PROVIDER_IDS,
  buildCompanionPromptPack,
  buildHubCacheKey,
  buildProjectFromMergedPlan,
  mergeProviderResults,
  parseProviderOutput,
  readHubCacheEntry,
  writeHubCacheEntry,
} from '../core/aiHub';
import {
  INSPIRATION_PROMPTS,
  SHREE_KRISHNA_TRAILER_PROMPT,
} from '../engine/promptDirector';
import { jobManager } from '../core/jobManager';

interface AIHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultAspectRatio: AspectRatio;
  onProjectBuilt: (project: Project) => void;
}

const STYLE_CHOICES: Array<{ value: VideoStyle; label: string }> = [
  { value: 'anime_manga', label: '2D Anime / Manga' },
  { value: 'cinematic_photoreal', label: 'Cinematic 35mm' },
  { value: 'cyberpunk_neon', label: 'Cyberpunk Neon' },
  { value: 'claymation', label: 'Stop-Motion Clay' },
  { value: 'pixel_art', label: '16-Bit Retro Pixel' },
  { value: 'vintage_film', label: 'Vintage 70s Film' },
  { value: 'minimal_motion', label: 'Kinetic Typography' },
];

const DURATION_CHOICES = [
  { value: 15, label: '15s' },
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 180, label: '3m' },
  { value: 900, label: '15m' },
];

export const AIHubModal: React.FC<AIHubModalProps> = ({
  isOpen,
  onClose,
  defaultAspectRatio,
  onProjectBuilt,
}) => {
  const [prompt, setPrompt] = useState<string>(SHREE_KRISHNA_TRAILER_PROMPT);
  const [style, setStyle] = useState<VideoStyle>('anime_manga');
  const [duration, setDuration] = useState<number>(60);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(defaultAspectRatio);
  const [mode, setMode] = useState<AIOrchestrationMode>('parallel_roles');
  const [workflowTab, setWorkflowTab] = useState<'parallel' | 'free_bridge'>('parallel');
  const [useCache, setUseCache] = useState<boolean>(true);

  const [enabledProviders, setEnabledProviders] = useState<Record<AIProviderId, boolean>>({
    gemini: true,
    chatgpt: true,
    claude: true,
  });

  const [serverStatus, setServerStatus] = useState<AIHubStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(false);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [lastRunMs, setLastRunMs] = useState<number | null>(null);
  const [winnerProviderId, setWinnerProviderId] = useState<AIProviderId | undefined>(undefined);
  const [providerResults, setProviderResults] = useState<Partial<Record<AIProviderId, AIProviderResult>>>({});

  const [pastedText, setPastedText] = useState<Record<AIProviderId, string>>({
    gemini: '',
    chatgpt: '',
    claude: '',
  });
  const [copiedId, setCopiedId] = useState<AIProviderId | 'all' | null>(null);

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/ai/hub/status', { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data: AIHubStatusResponse = await res.json();
        setServerStatus(data);
        if (!data.anyConfigured) {
          setWorkflowTab('free_bridge');
        }
      }
    } catch {
      setServerStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setAspectRatio(defaultAspectRatio);
    fetchStatus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, defaultAspectRatio, isRunning, onClose, fetchStatus]);

  const promptPack = useMemo(
    () =>
      buildCompanionPromptPack({
        prompt: prompt || 'Short animated film sequence',
        duration,
        style,
        aspectRatio,
        mode,
      }),
    [prompt, duration, style, aspectRatio, mode]
  );

  // Live-parse any text pasted from free ChatGPT, Claude, or Gemini web chats
  const pastedResults = useMemo<Partial<Record<AIProviderId, AIProviderResult>>>(() => {
    const out: Partial<Record<AIProviderId, AIProviderResult>> = {};
    for (const id of AI_PROVIDER_IDS) {
      const text = pastedText[id]?.trim();
      if (!text) continue;
      const parsed = parseProviderOutput(text, duration);
      if (parsed) {
        out[id] = {
          providerId: id,
          status: 'success',
          source: 'free_web_paste',
          role: promptPack[id].role,
          rawText: text,
          storyboard: parsed,
          message: `Parsed ${parsed.scenes?.length || 0} scene(s) from pasted response.`,
        };
      }
    }
    return out;
  }, [pastedText, duration, promptPack]);

  // Combine pasted web responses (highest manual intent) with API/cache results
  const combinedResults = useMemo<AIProviderResult[]>(() => {
    const list: AIProviderResult[] = [];
    for (const id of AI_PROVIDER_IDS) {
      if (!enabledProviders[id]) continue;
      if (pastedResults[id]) {
        list.push(pastedResults[id]!);
      } else if (providerResults[id]) {
        list.push(providerResults[id]!);
      }
    }
    return list;
  }, [enabledProviders, pastedResults, providerResults]);

  const mergedPreview = useMemo(
    () => mergeProviderResults(combinedResults, prompt, duration, style),
    [combinedResults, prompt, duration, style]
  );

  if (!isOpen) return null;

  const activeProviderIds = AI_PROVIDER_IDS.filter((id) => enabledProviders[id]);

  const toggleProvider = (id: AIProviderId) => {
    setEnabledProviders((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      // Ensure at least one platform remains enabled
      if (!AI_PROVIDER_IDS.some((p) => next[p])) return prev;
      return next;
    });
  };

  const handleCopyPrompt = async (id: AIProviderId | 'all') => {
    const textToCopy =
      id === 'all'
        ? activeProviderIds
            .map(
              (pid) =>
                `=== ${AI_PROVIDERS[pid].platformName} (${promptPack[pid].roleTitle}) ===\n${promptPack[pid].promptText}`
            )
            .join('\n\n')
        : promptPack[id].promptText;

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      setRunError('Clipboard copy was blocked by browser permissions. Select the prompt text manually.');
    }
  };

  const handleRunParallel = async () => {
    if (!prompt.trim() || prompt.trim().length < 3) {
      setRunError('Enter a video brief (at least 3 characters) before running plugins.');
      return;
    }

    setRunError(null);
    setWinnerProviderId(undefined);
    setLastRunMs(null);

    const cacheKey = buildHubCacheKey({
      prompt,
      duration,
      style,
      providers: activeProviderIds,
      mode,
    });

    if (useCache) {
      const cached = readHubCacheEntry(cacheKey);
      if (cached && cached.results.length > 0) {
        const nextMap: Partial<Record<AIProviderId, AIProviderResult>> = {};
        for (const r of cached.results) {
          nextMap[r.providerId] = {
            ...r,
            status: 'cached',
            source: 'cache',
            message: `Loaded from local cache (saved free-tier quota).`,
          };
        }
        setProviderResults(nextMap);
        setLastRunMs(0);
        return;
      }
    }

    setIsRunning(true);
    const runningMap: Partial<Record<AIProviderId, AIProviderResult>> = {};
    for (const id of activeProviderIds) {
      runningMap[id] = {
        providerId: id,
        status: 'running',
        source: 'server_api',
        role: promptPack[id].role,
        message: `Running ${AI_PROVIDERS[id].name}...`,
      };
    }
    setProviderResults(runningMap);

    const job = jobManager.createJob({
      projectId: `hub_${Date.now()}`,
      title: `Multi-AI Hub (${activeProviderIds.map((p) => AI_PROVIDERS[p].name).join(' + ')})`,
      prompt,
      styleTarget: style,
      modelId: 'jarsow-multi-ai-hub',
      modelName: activeProviderIds.map((p) => AI_PROVIDERS[p].name).join(' · '),
      backendType: 'self_hosted_http',
      isRealNeuralInference: false,
      inputParameters: { duration, style, aspectRatio, mode, providers: activeProviderIds },
    });

    jobManager.transitionStatus(job.id, 'validating', {
      progress: 20,
      step: 'Checking enabled AI plugins',
      logMessage: `Dispatching parallel brief to: ${activeProviderIds.join(', ')}`,
    });
    jobManager.transitionStatus(job.id, 'processing', {
      progress: 50,
      step: 'Executing AI plugins simultaneously',
    });

    try {
      const res = await fetch('/api/ai/hub/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          duration,
          style,
          aspectRatio,
          providers: activeProviderIds,
          mode,
        }),
        signal: AbortSignal.timeout(35_000),
      });

      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errPayload.error || `Server returned HTTP ${res.status}`);
      }

      const data: AIHubRunResponse = await res.json();
      const nextMap: Partial<Record<AIProviderId, AIProviderResult>> = {};
      for (const r of data.results) {
        nextMap[r.providerId] = r;
      }
      setProviderResults(nextMap);
      setLastRunMs(data.durationMs);
      setWinnerProviderId(data.winnerProviderId);

      const successes = data.results.filter((r) => r.status === 'success');
      if (useCache && successes.length > 0) {
        writeHubCacheEntry(cacheKey, successes);
      }

      if (successes.length > 0) {
        jobManager.transitionStatus(job.id, 'completed', {
          progress: 100,
          step: 'Merged multi-AI outputs',
          logMessage: `${successes.length}/${data.results.length} plugin(s) succeeded in ${data.durationMs}ms.`,
        });
      } else {
        jobManager.transitionStatus(job.id, 'completed', {
          progress: 100,
          step: 'Ready for Free Web Bridge',
          logMessage:
            'No live server keys returned output. Copy tailored prompts to free ChatGPT, Claude, or Gemini web chats.',
        });
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not reach the Multi-AI Hub server endpoint.';
      setRunError(msg);
      setProviderResults({});
      jobManager.transitionStatus(job.id, 'failed', {
        error: { code: 'HUB_NETWORK_ERROR', message: msg },
        logMessage: msg,
      });
    } finally {
      setIsRunning(false);
    }
  };

  const handleMergeAndBuild = () => {
    if (!mergedPreview) {
      setRunError(
        'No usable scene output yet. Run configured live plugins or paste a response from free Gemini, ChatGPT, or Claude.'
      );
      return;
    }

    const project = buildProjectFromMergedPlan(mergedPreview, {
      duration,
      style,
      aspectRatio,
    });

    const job = jobManager.createJob({
      projectId: project.id,
      title: `Merged Timeline: ${project.name}`,
      prompt,
      styleTarget: style,
      modelId: 'jarsow-procedural-preview-v1',
      modelName: `Multi-AI (${mergedPreview.contributors.map((c) => AI_PROVIDERS[c].name).join(' + ')}) -> Canvas Preview`,
      backendType: 'procedural_canvas',
      isRealNeuralInference: false,
      inputParameters: {
        duration,
        contributors: mergedPreview.contributors,
        continuityNotes: mergedPreview.continuityNotes,
      },
    });
    jobManager.transitionStatus(job.id, 'validating', { progress: 40 });
    jobManager.transitionStatus(job.id, 'processing', { progress: 80 });
    jobManager.transitionStatus(job.id, 'completed', {
      progress: 100,
      logMessage: `Built ${project.videoClips.length} scenes (${duration}s) combining ${mergedPreview.contributors.join(', ')}.`,
    });

    onProjectBuilt(project);
    onClose();
  };

  const getServerInfo = (id: AIProviderId) =>
    serverStatus?.providers.find((p) => p.id === id);

  const renderStatusText = (id: AIProviderId) => {
    const pasted = pastedResults[id];
    const apiRes = providerResults[id];
    const srv = getServerInfo(id);

    if (pasted) {
      return {
        label: `Pasted · ${pasted.storyboard?.scenes?.length || 0} scenes`,
        tone: 'text-emerald-400',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (apiRes?.status === 'running') {
      return {
        label: 'Running...',
        tone: 'text-indigo-300',
        icon: <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />,
      };
    }
    if (apiRes?.status === 'success') {
      return {
        label: `Ready · ${apiRes.latencyMs ?? 0}ms`,
        tone: 'text-emerald-400',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (apiRes?.status === 'cached') {
      return {
        label: 'Cached result',
        tone: 'text-sky-300',
        icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (apiRes?.status === 'rate_limited') {
      return {
        label: 'Rate limited',
        tone: 'text-amber-300',
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (apiRes?.status === 'not_configured') {
      return {
        label: 'Free Web Bridge',
        tone: 'text-amber-300',
        icon: <ExternalLink className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (apiRes?.status === 'timeout' || apiRes?.status === 'error') {
      return {
        label: 'Fallback needed',
        tone: 'text-rose-300',
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    if (srv?.configured) {
      return {
        label: `Server ready · ${srv.model}`,
        tone: 'text-emerald-400',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      };
    }
    return {
      label: statusLoading ? 'Checking...' : 'Free Web Bridge',
      tone: 'text-neutral-400',
      icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
    };
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-hub-title"
    >
      <div className="w-full max-w-6xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-neutral-800 bg-neutral-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-neutral-800 border border-neutral-700 flex items-center justify-center shrink-0">
              <Blocks className="w-4 h-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <h2 id="ai-hub-title" className="text-sm font-semibold text-white truncate">
                Multi-AI Plugin Hub
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                Plug in Gemini, ChatGPT, and Claude together via server connectors or zero-cost Free Web Bridge.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-lg bg-neutral-950 border border-neutral-800">
              <button
                type="button"
                onClick={() => setWorkflowTab('parallel')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  workflowTab === 'parallel'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                Live Parallel Run
              </button>
              <button
                type="button"
                onClick={() => setWorkflowTab('free_bridge')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  workflowTab === 'free_bridge'
                    ? 'bg-neutral-800 text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                Free Web Bridge
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Multi-AI Hub"
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Shared Brief & Orchestration Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pb-4 border-b border-neutral-800">
            <div className="lg:col-span-6 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="aihub-brief" className="text-xs font-medium text-neutral-300">
                  Shared Production Brief
                </label>
                <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                  <button
                    type="button"
                    onClick={() => {
                      setPrompt(INSPIRATION_PROMPTS[0].prompt);
                      setStyle('anime_manga');
                      setDuration(60);
                    }}
                    className="hover:text-amber-300 transition-colors whitespace-nowrap"
                  >
                    60s Krishna Anime
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPrompt(INSPIRATION_PROMPTS[1].prompt);
                      setStyle('cyberpunk_neon');
                      setDuration(15);
                    }}
                    className="hover:text-sky-300 transition-colors whitespace-nowrap"
                  >
                    Cyberpunk
                  </button>
                </div>
              </div>
              <textarea
                id="aihub-brief"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe your video, scenes, style, and mood..."
                className="w-full h-20 bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white resize-none focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2.5 content-start">
              <div>
                <label htmlFor="aihub-style" className="block text-xs font-medium text-neutral-400 mb-1">
                  Visual Style
                </label>
                <select
                  id="aihub-style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value as VideoStyle)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  {STYLE_CHOICES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="aihub-duration" className="block text-xs font-medium text-neutral-400 mb-1">
                  Duration
                </label>
                <select
                  id="aihub-duration"
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-sky-500"
                >
                  {DURATION_CHOICES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="aihub-ratio" className="block text-xs font-medium text-neutral-400 mb-1">
                  Aspect Ratio
                </label>
                <select
                  id="aihub-ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                  <option value="4:5">4:5</option>
                  <option value="21:9">21:9</option>
                </select>
              </div>

              <div className="col-span-2">
                <label htmlFor="aihub-mode" className="block text-xs font-medium text-neutral-400 mb-1">
                  Orchestration Mode
                </label>
                <select
                  id="aihub-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as AIOrchestrationMode)}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="parallel_roles">All 3 Together — Specialist Roles (Recommended)</option>
                  <option value="fastest_first">Fastest Winner — Lowest Latency First</option>
                  <option value="compare_all">Compare All — Full Director Draft Each</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={useCache}
                    onChange={(e) => setUseCache(e.target.checked)}
                    className="rounded border-neutral-700 bg-neutral-950 accent-sky-500"
                  />
                  <span className="whitespace-nowrap">Cache quota</span>
                </label>
              </div>
            </div>
          </div>

          {runError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{runError}</span>
            </div>
          )}

          {/* Free Web Bridge quick action strip */}
          {workflowTab === 'free_bridge' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-300">
              <span>
                Use your free Gemini, ChatGPT, and Claude accounts side-by-side with zero API keys: copy each role prompt, open the free chat, and paste the replies back below.
              </span>
              <button
                type="button"
                onClick={() => handleCopyPrompt('all')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white font-medium whitespace-nowrap transition-colors"
              >
                {copiedId === 'all' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'all' ? 'Copied All 3' : 'Copy All 3 Prompts'}</span>
              </button>
            </div>
          )}

          {/* 3-Column Simultaneous Plugin Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {AI_PROVIDER_IDS.map((id) => {
              const meta = AI_PROVIDERS[id];
              const isEnabled = enabledProviders[id];
              const pack = promptPack[id];
              const statusInfo = renderStatusText(id);
              const activeResult = pastedResults[id] || providerResults[id];
              const isWinner = winnerProviderId === id && mode === 'fastest_first';

              return (
                <section
                  key={id}
                  className={`flex flex-col rounded-lg border p-3.5 space-y-3 transition-opacity ${
                    isEnabled
                      ? 'bg-neutral-950 border-neutral-800'
                      : 'bg-neutral-950/50 border-neutral-800/60 opacity-60'
                  }`}
                >
                  {/* Plugin Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isEnabled}
                            onChange={() => toggleProvider(id)}
                            aria-label={`Enable ${meta.name} plugin`}
                            className="accent-sky-500"
                          />
                          <span className="text-sm font-semibold text-white whitespace-nowrap">
                            {meta.name}
                          </span>
                        </label>
                        {isWinner && (
                          <span className="text-[11px] font-medium text-amber-300 whitespace-nowrap">
                            Fastest
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-neutral-400 mt-0.5 truncate">
                        {pack.roleTitle}
                      </div>
                    </div>

                    <div className={`flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${statusInfo.tone}`}>
                      {statusInfo.icon}
                      <span>{statusInfo.label}</span>
                    </div>
                  </div>

                  {/* Role strengths */}
                  <p className="text-[11px] text-neutral-500 leading-relaxed">
                    {meta.strengths}
                  </p>

                  {/* Free Web Companion Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(id)}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700/80 text-xs text-neutral-200 font-medium whitespace-nowrap transition-colors"
                    >
                      {copiedId === id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Prompt</span>
                        </>
                      )}
                    </button>

                    <a
                      href={meta.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700/80 text-xs text-sky-300 font-medium whitespace-nowrap transition-colors"
                    >
                      <span>Open {meta.name}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Paste Response Box (Free Web Bridge) */}
                  <div className="space-y-1 flex-1 flex flex-col">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor={`paste-${id}`} className="text-neutral-400 font-medium">
                        {workflowTab === 'free_bridge'
                          ? `Paste ${meta.name} Reply`
                          : `Paste Free Web Reply (Optional)`}
                      </label>
                      {pastedText[id] && (
                        <button
                          type="button"
                          onClick={() => setPastedText((prev) => ({ ...prev, [id]: '' }))}
                          className="text-neutral-500 hover:text-neutral-200 transition-colors"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <textarea
                      id={`paste-${id}`}
                      value={pastedText[id]}
                      onChange={(e) =>
                        setPastedText((prev) => ({ ...prev, [id]: e.target.value }))
                      }
                      placeholder={`Paste JSON or bulleted scenes from free ${meta.name} chat...`}
                      className="w-full h-24 bg-neutral-900 border border-neutral-800 rounded-md px-2.5 py-2 text-[11px] font-mono text-neutral-100 resize-none focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  {/* Result Preview */}
                  {activeResult && (
                    <div className="pt-2 border-t border-neutral-800 text-[11px] space-y-1">
                      {activeResult.message && (
                        <div className="text-neutral-300 leading-snug">
                          {activeResult.message}
                        </div>
                      )}
                      {activeResult.storyboard?.title && (
                        <div className="text-white font-medium truncate">
                          {activeResult.storyboard.title}
                        </div>
                      )}
                      {activeResult.storyboard?.scenes && activeResult.storyboard.scenes.length > 0 && (
                        <div className="text-neutral-400 font-mono tabular-nums">
                          {activeResult.storyboard.scenes.length} scene(s)
                          {activeResult.storyboard.hookLine
                            ? ` · Hook ready`
                            : ''}
                          {activeResult.storyboard.continuityNotes?.length
                            ? ` · ${activeResult.storyboard.continuityNotes.length} note(s)`
                            : ''}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* Merged Consensus Preview */}
          {mergedPreview && (
            <div className="pt-3 border-t border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-white font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Merged Output: {mergedPreview.storyboard.title}</span>
                </div>
                <div className="text-neutral-400 font-mono tabular-nums text-[11px]">
                  {mergedPreview.storyboard.scenes.length} scenes · {duration}s total · Audio: {mergedPreview.audioSynth.replace(/_/g, ' ')} · Sources: {mergedPreview.contributors.map((c) => AI_PROVIDERS[c].name).join(' + ')}
                </div>
              </div>
              {mergedPreview.continuityNotes.length > 0 && (
                <div className="text-[11px] text-neutral-400 max-w-sm truncate">
                  Note: {mergedPreview.continuityNotes[0]}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-neutral-800 bg-neutral-900">
          <div className="text-xs text-neutral-400 font-mono tabular-nums">
            {activeProviderIds.length} plugin(s) enabled
            {lastRunMs !== null && ` · Last run ${lastRunMs}ms`}
            {mergedPreview ? ` · Ready to merge (${mergedPreview.contributors.length} source${mergedPreview.contributors.length === 1 ? '' : 's'})` : ''}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isRunning}
              className="px-3.5 py-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors whitespace-nowrap"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleRunParallel}
              disabled={isRunning || activeProviderIds.length === 0}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-100 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5 text-sky-400" />
              <span>{isRunning ? 'Running Plugins...' : 'Run All Plugins'}</span>
            </button>

            <button
              type="button"
              onClick={handleMergeAndBuild}
              disabled={isRunning || !mergedPreview}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-950 bg-white hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Merge &amp; Build Timeline</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
