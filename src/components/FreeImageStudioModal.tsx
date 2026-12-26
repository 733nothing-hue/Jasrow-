import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Image as ImageIcon,
  Copy,
  Check,
  Upload,
  ClipboardPaste,
  ExternalLink,
  Trash2,
  Sparkles,
  AlertCircle,
  Wand2,
  Download,
  Plus,
  Loader2,
  RefreshCw,
  Square,
} from 'lucide-react';
import { ImageAtmosphereType, Project, VideoClip } from '../types/video';
import {
  buildBatchImagePromptSheet,
  buildSceneImagePrompt,
  CAMERA_MOTION_PRESETS,
  CameraMotionPresetId,
  compressImageFileToDataUrl,
  estimateDataUrlBytes,
  formatBytesCompact,
  FREE_IMAGE_PLATFORMS,
  getCameraMotionPreset,
  IMAGE_ATMOSPHERE_OPTIONS,
  inferAtmosphereForClip,
  inferDefaultCharacterAnchor,
} from '../core/imageDirector';
import {
  AI_ART_STYLE_PRESETS,
  AIArtEngineId,
  AIArtGenerateResult,
  AIArtModelInfo,
  AIArtModelsResponse,
  AIArtStyleId,
  getAIArtStylePreset,
} from '../core/aiArtEngine';
import { isShreeKrishnaPrompt } from '../engine/promptDirector';

interface FreeImageStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  onUpdateProject: (partial: Partial<Project>) => void;
}

interface GeneratedPreview {
  dataUrl: string;
  prompt: string;
  model: string;
  engine: AIArtEngineId;
  seed: number;
  width: number;
  height: number;
  styleId: AIArtStyleId;
}

function inferDefaultStyle(project: Project): AIArtStyleId {
  const joined = `${project.name} ${project.videoClips.map((c) => c.prompt).join(' ')}`;
  if (isShreeKrishnaPrompt(joined)) return 'krishna_anime';
  const style = project.videoClips[0]?.style;
  if (style === 'cyberpunk_neon') return 'cyberpunk_anime';
  if (style === 'cinematic_photoreal' || style === 'vintage_film') return 'cinematic_film';
  return 'sakuga_anime';
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export const FreeImageStudioModal: React.FC<FreeImageStudioModalProps> = ({
  isOpen,
  onClose,
  project,
  onUpdateProject,
}) => {
  const [anchor, setAnchor] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyClipId, setBusyClipId] = useState<string | null>(null);
  const [activePasteTargetId, setActivePasteTargetId] = useState<string | null>(null);
  const [dragOverClipId, setDragOverClipId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Built-in AI Art Engine state
  const [engine, setEngine] = useState<AIArtEngineId>('aihorde');
  const [styleId, setStyleId] = useState<AIArtStyleId>('sakuga_anime');
  const [hordeModels, setHordeModels] = useState<AIArtModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('Flat-2D Animerge');
  const [loadingModels, setLoadingModels] = useState(false);

  const [quickPrompt, setQuickPrompt] = useState('');
  const [seedInput, setSeedInput] = useState<string>('');
  const [generatingTarget, setGeneratingTarget] = useState<string | null>(null); // 'quick' | clipId
  const [queueLabel, setQueueLabel] = useState<string | null>(null);
  const [generatedPreview, setGeneratedPreview] = useState<GeneratedPreview | null>(null);

  const activeJobIdRef = useRef<string | null>(null);
  const cancelPollRef = useRef<boolean>(false);

  const stopPolling = (sendCancel = false) => {
    cancelPollRef.current = true;
    const jobId = activeJobIdRef.current;
    activeJobIdRef.current = null;
    if (sendCancel && jobId) {
      fetch(`/api/ai/art/job/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => {});
    }
    setGeneratingTarget(null);
    setQueueLabel(null);
  };

  const loadModels = async () => {
    setLoadingModels(true);
    try {
      const res = await fetch('/api/ai/art/models');
      if (!res.ok) return;
      const data = (await res.json()) as AIArtModelsResponse;
      if (Array.isArray(data.hordeModels) && data.hordeModels.length > 0) {
        setHordeModels(data.hordeModels);
        setSelectedModel((prev) =>
          data.hordeModels.some((m) => m.name === prev) ? prev : data.hordeModels[0].name
        );
      }
    } catch {
      // Keep UI usable with defaults if offline
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopPolling(false);
      return;
    }
    setAnchor(inferDefaultCharacterAnchor(project.videoClips));
    const defaultStyle = inferDefaultStyle(project);
    setStyleId(defaultStyle);
    setErrorMsg(null);
    setInfoMsg(null);
    setActivePasteTargetId(project.selectedClipId || project.videoClips[0]?.id || null);
    if (!quickPrompt) {
      const selected =
        project.videoClips.find((c) => c.id === project.selectedClipId) || project.videoClips[0];
      setQuickPrompt(
        selected?.prompt ||
          'Swordsman standing on a misty mountain ridge under a giant full moon, glowing blue water arc blade'
      );
    }
    loadModels();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      stopPolling(false);
    };
  }, [isOpen, project.id, onClose]);

  const attachBlobToClip = async (clipId: string, blob: Blob, sourceLabel = 'artwork') => {
    setBusyClipId(clipId);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const compressed = await compressImageFileToDataUrl(blob, 1024, 0.82);
      const updated = project.videoClips.map((c, idx) => {
        if (c.id !== clipId) return c;
        const motionPreset = CAMERA_MOTION_PRESETS[idx % CAMERA_MOTION_PRESETS.length];
        const autoAtmo =
          c.imageAtmosphere && c.imageAtmosphere !== 'none'
            ? c.imageAtmosphere
            : inferAtmosphereForClip(c);
        return {
          ...c,
          customImageData: compressed.dataUrl,
          kenBurns: c.kenBurns?.enabled ? c.kenBurns : motionPreset.kenBurns,
          imageAtmosphere: autoAtmo,
          imageAtmosphereIntensity: c.imageAtmosphereIntensity ?? 0.65,
        };
      });
      onUpdateProject({
        videoClips: updated,
        selectedClipId: clipId,
        selectedLayer: 'video',
      });
      setInfoMsg(
        `Attached ${compressed.width}×${compressed.height} ${sourceLabel} (${formatBytesCompact(compressed.byteSize)}) with animated motion & atmosphere.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process that image file. Try PNG, JPG, or WebP.');
    } finally {
      setBusyClipId(null);
    }
  };

  // Global Ctrl+V image paste straight into the active scene card while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = (e: ClipboardEvent) => {
      const targetId = activePasteTargetId || project.videoClips[0]?.id;
      if (!targetId) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            attachBlobToClip(targetId, blob);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  const enhancedStats = useMemo(() => {
    const withImages = project.videoClips.filter((c) => Boolean(c.customImageData));
    const totalBytes = withImages.reduce(
      (sum, c) => sum + (c.customImageData ? estimateDataUrlBytes(c.customImageData) : 0),
      0
    );
    return {
      count: withImages.length,
      total: project.videoClips.length,
      totalBytes,
    };
  }, [project.videoClips]);

  if (!isOpen) return null;

  const updateClip = (clipId: string, partial: Partial<VideoClip>) => {
    const updated = project.videoClips.map((c) => (c.id === clipId ? { ...c, ...partial } : c));
    onUpdateProject({ videoClips: updated });
  };

  const runBuiltInGeneration = async (
    targetKey: string,
    promptText: string,
    explicitSeed?: number,
    attachToClipId?: string
  ) => {
    if (generatingTarget) return;
    const cleaned = promptText.trim();
    if (cleaned.length < 3) {
      setErrorMsg('Enter a scene description of at least 3 characters before generating.');
      return;
    }

    cancelPollRef.current = false;
    activeJobIdRef.current = null;
    setErrorMsg(null);
    setInfoMsg(null);
    setGeneratingTarget(targetKey);
    setQueueLabel(
      engine === 'pollinations'
        ? 'Rendering via Instant Free AI...'
        : `Sending to Anime GPU Cluster (${selectedModel})...`
    );

    const chosenSeed =
      explicitSeed && explicitSeed > 0
        ? explicitSeed
        : seedInput.trim() && Number(seedInput) > 0
        ? Math.floor(Number(seedInput))
        : Math.floor(Math.random() * 2_000_000_000) + 1;

    try {
      const res = await fetch('/api/ai/art/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          prompt: cleaned,
          styleId,
          aspectRatio: project.aspectRatio,
          seed: chosenSeed,
          model: engine === 'aihorde' ? selectedModel : undefined,
          characterAnchor: anchor,
        }),
      });

      const payload = (await res.json()) as AIArtGenerateResult;
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'AI art generation failed. Try switching engines.');
      }

      let finalDataUrl = payload.dataUrl;
      let finalModel = payload.model || selectedModel;

      if (payload.status === 'queued' && payload.jobId) {
        activeJobIdRef.current = payload.jobId;
        const maxChecks = 48; // ~2.5 min cap
        for (let attempt = 0; attempt < maxChecks; attempt++) {
          if (cancelPollRef.current) return;
          setQueueLabel((prev) =>
            attempt === 0
              ? `Queued on ${payload.model} · est. ${payload.waitTimeSec ?? 20}s`
              : prev || `Rendering on ${payload.model}...`
          );
          await new Promise((r) => window.setTimeout(r, 3200));
          if (cancelPollRef.current) return;

          const statusRes = await fetch(`/api/ai/art/status/${encodeURIComponent(payload.jobId)}`);
          const st = (await statusRes.json()) as {
            ok?: boolean;
            status?: string;
            dataUrl?: string;
            model?: string;
            workerName?: string;
            queuePosition?: number;
            waitTimeSec?: number;
            error?: string;
          };

          if (!statusRes.ok || st.status === 'failed' || st.ok === false) {
            throw new Error(st.error || 'GPU worker could not finish this frame.');
          }
          if (st.status === 'done' && st.dataUrl) {
            finalDataUrl = st.dataUrl;
            finalModel = st.model || finalModel;
            break;
          }
          const posText =
            typeof st.queuePosition === 'number' && st.queuePosition > 0
              ? `Queue #${st.queuePosition}`
              : 'Rendering';
          const etaText =
            typeof st.waitTimeSec === 'number' && st.waitTimeSec > 0
              ? ` · ~${st.waitTimeSec}s left`
              : '';
          setQueueLabel(`${posText} (${finalModel})${etaText}`);
        }
      }

      if (cancelPollRef.current) return;
      if (!finalDataUrl) {
        throw new Error('Generation timed out waiting for a free GPU worker. Try again or switch to Instant Free.');
      }

      const preview: GeneratedPreview = {
        dataUrl: finalDataUrl,
        prompt: cleaned,
        model: finalModel,
        engine,
        seed: chosenSeed,
        width: payload.width,
        height: payload.height,
        styleId,
      };
      setGeneratedPreview(preview);

      if (attachToClipId) {
        const blob = await dataUrlToBlob(finalDataUrl);
        await attachBlobToClip(attachToClipId, blob, `AI art (${finalModel})`);
      } else {
        setInfoMsg(
          `Generated ${payload.width}×${payload.height} AI artwork via ${finalModel} (seed ${chosenSeed}). Attach it to any shot or add as a new clip.`
        );
      }
    } catch (err: any) {
      if (!cancelPollRef.current) {
        setErrorMsg(err?.message || 'AI art generation failed. Try switching engines.');
      }
    } finally {
      activeJobIdRef.current = null;
      setGeneratingTarget(null);
      setQueueLabel(null);
    }
  };

  const handleAddPreviewAsNewClip = async () => {
    if (!generatedPreview) return;
    setErrorMsg(null);
    try {
      const blob = await dataUrlToBlob(generatedPreview.dataUrl);
      const compressed = await compressImageFileToDataUrl(blob, 1024, 0.82);
      const stylePreset = getAIArtStylePreset(generatedPreview.styleId);
      const lastEnd = project.videoClips.reduce(
        (max, c) => Math.max(max, c.startTime + c.duration),
        0
      );
      const newDuration = 5;
      const newId = `aiart_clip_${Date.now()}`;
      const newClip: VideoClip = {
        id: newId,
        name: generatedPreview.prompt.slice(0, 32) || 'AI Art Shot',
        startTime: Number(lastEnd.toFixed(2)),
        duration: newDuration,
        layer: 'video',
        prompt: generatedPreview.prompt,
        generatorType: 'anime_action',
        style: stylePreset.id === 'cinematic_film' ? 'cinematic_photoreal' : 'anime_manga',
        speed: 1,
        volume: 1,
        blendMode: 'source-over',
        transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        keyframes: [
          { time: 0, transform: { x: 0, y: 0, scale: 1.0, rotation: 0, opacity: 1 } },
          { time: newDuration, transform: { x: 0, y: 0, scale: 1.1, rotation: 0, opacity: 1 } },
        ],
        transitionIn: { type: project.videoClips.length > 0 ? 'dissolve' : 'none', duration: 0.4 },
        transitionOut: { type: 'none', duration: 0 },
        colorGrade: 'normal',
        filterSettings: {
          brightness: 1.0,
          contrast: 1.06,
          saturation: 1.1,
          blur: 0,
          hueRotate: 0,
          sepia: 0,
          invert: 0,
          vignette: 0.2,
          filmGrain: 0.05,
        },
        chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.12, smoothness: 0.05 },
        kenBurns: CAMERA_MOTION_PRESETS[0].kenBurns,
        customImageData: compressed.dataUrl,
        imageAtmosphere: stylePreset.atmosphereHint,
        imageAtmosphereIntensity: 0.55,
        seed: generatedPreview.seed,
      };
      const nextDuration = Math.max(project.duration, Number((lastEnd + newDuration).toFixed(2)));
      onUpdateProject({
        videoClips: [...project.videoClips, newClip],
        duration: nextDuration,
        selectedClipId: newId,
        selectedLayer: 'video',
      });
      setInfoMsg(`Added new 5s animated clip "${newClip.name}" to the end of your timeline.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not add clip from generated image.');
    }
  };

  const handleDownloadPreview = () => {
    if (!generatedPreview) return;
    const a = document.createElement('a');
    a.href = generatedPreview.dataUrl;
    a.download = `jarsow-ai-art-${generatedPreview.seed}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      setErrorMsg('Clipboard copy was blocked by the browser. Select the prompt text manually.');
    }
  };

  const handleClipboardButtonPaste = async (clipId: string) => {
    setActivePasteTargetId(clipId);
    setErrorMsg(null);
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setInfoMsg('Press Ctrl+V (or Cmd+V) right now to paste an image copied from Gemini or ChatGPT.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          await attachBlobToClip(clipId, blob);
          return;
        }
      }
      setInfoMsg('No image found on clipboard yet. Copy an image from Gemini/ChatGPT and click Paste again.');
    } catch {
      setInfoMsg('Browser blocked direct clipboard read. Click this card and press Ctrl+V (or Cmd+V).');
    }
  };

  const handleEnhanceAllScenes = () => {
    const updated = project.videoClips.map((clip, idx) => {
      const preset = CAMERA_MOTION_PRESETS[idx % CAMERA_MOTION_PRESETS.length];
      return {
        ...clip,
        kenBurns: preset.kenBurns,
        imageAtmosphere: inferAtmosphereForClip(clip),
        imageAtmosphereIntensity: 0.65,
      };
    });
    onUpdateProject({ videoClips: updated });
    setInfoMsg(`Applied varied camera motion & atmospheric particles to all ${updated.length} scene(s).`);
  };

  const handleCopyAllPrompts = () => {
    const sheet = buildBatchImagePromptSheet(project.videoClips, {
      aspectRatio: project.aspectRatio,
      characterAnchor: anchor,
      projectName: project.name,
    });
    handleCopy('all', sheet);
  };

  const targetClipForPreview =
    project.videoClips.find((c) => c.id === activePasteTargetId) || project.videoClips[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="free-image-studio-title"
    >
      <div className="w-full max-w-5xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-neutral-800 bg-neutral-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <Wand2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 id="free-image-studio-title" className="text-sm font-semibold text-white truncate">
                Built-In Free AI Art Studio
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                Generate real anime &amp; cinema artwork right inside JARSOW with no API key required — or upload/paste your own frames.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Art Studio"
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Built-In AI Art Generator Panel */}
          <div className="p-5 border-b border-neutral-800 bg-neutral-950/70 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Engine Selector */}
              <div className="md:col-span-4 space-y-1">
                <label htmlFor="ai-art-engine" className="block text-[11px] font-medium text-neutral-300">
                  Free AI Engine (No Key Needed)
                </label>
                <select
                  id="ai-art-engine"
                  value={engine}
                  onChange={(e) => setEngine(e.target.value as AIArtEngineId)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="aihorde">Anime GPU Cluster (AI Horde · Free)</option>
                  <option value="pollinations">Instant Free (Pollinations · ~1/45s)</option>
                </select>
              </div>

              {/* Style Selector */}
              <div className="md:col-span-4 space-y-1">
                <label htmlFor="ai-art-style" className="block text-[11px] font-medium text-neutral-300">
                  Art Style Preset
                </label>
                <select
                  id="ai-art-style"
                  value={styleId}
                  onChange={(e) => setStyleId(e.target.value as AIArtStyleId)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {AI_ART_STYLE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Live Anime Model Selector (AI Horde) OR Seed */}
              <div className="md:col-span-4 space-y-1">
                {engine === 'aihorde' ? (
                  <>
                    <div className="flex items-center justify-between">
                      <label htmlFor="ai-art-model" className="block text-[11px] font-medium text-neutral-300">
                        SFW Anime Model
                      </label>
                      <button
                        type="button"
                        onClick={loadModels}
                        disabled={loadingModels}
                        className="text-[10px] text-sky-300 hover:text-sky-200 flex items-center gap-1"
                        title="Refresh live GPU queue counts"
                      >
                        <RefreshCw className={`w-2.5 h-2.5 ${loadingModels ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    </div>
                    <select
                      id="ai-art-model"
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {hordeModels.length === 0 ? (
                        <option value="Flat-2D Animerge">Flat-2D Animerge</option>
                      ) : (
                        hordeModels.map((m) => (
                          <option key={m.name} value={m.name}>
                            {m.name} · {m.count} GPU · ~{m.eta}s
                          </option>
                        ))
                      )}
                    </select>
                  </>
                ) : (
                  <>
                    <label htmlFor="ai-art-seed" className="block text-[11px] font-medium text-neutral-300">
                      Optional Seed (Blank = Random)
                    </label>
                    <input
                      id="ai-art-seed"
                      type="number"
                      min={1}
                      value={seedInput}
                      onChange={(e) => setSeedInput(e.target.value)}
                      placeholder="e.g. 77421"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </>
                )}
              </div>
            </div>

            {/* Prompt Input + Generate Button */}
            <div className="flex flex-col md:flex-row gap-2.5">
              <textarea
                aria-label="AI art prompt"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                rows={2}
                placeholder="Describe your anime keyframe (e.g., young swordsman swinging glowing crimson flame arc in dark rain-soaked bamboo forest)..."
                className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 resize-none"
              />
              <div className="flex md:flex-col gap-2 shrink-0 justify-end">
                {generatingTarget ? (
                  <button
                    type="button"
                    onClick={() => stopPolling(true)}
                    className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-xs font-semibold text-white whitespace-nowrap transition-colors"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => runBuiltInGeneration('quick', quickPrompt)}
                    className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-neutral-950 whitespace-nowrap transition-colors"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Generate AI Art</span>
                  </button>
                )}
                <span className="text-[10px] text-neutral-500 text-center hidden md:block">
                  {project.aspectRatio} · Safe SFW
                </span>
              </div>
            </div>

            {/* Live Queue Status */}
            {queueLabel && (
              <div className="px-3 py-2 rounded-lg bg-sky-950/40 border border-sky-500/35 text-xs text-sky-200 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-sky-400" />
                <span>{queueLabel}</span>
              </div>
            )}

            {/* Status / Error Feedback */}
            {errorMsg && (
              <div className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                {engine === 'pollinations' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEngine('aihorde');
                      setErrorMsg(null);
                    }}
                    className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[11px] text-sky-200 whitespace-nowrap shrink-0"
                  >
                    Switch to AI Horde
                  </button>
                )}
              </div>
            )}

            {infoMsg && !errorMsg && (
              <div className="px-3 py-2 rounded-lg bg-emerald-950/40 border border-emerald-500/35 text-xs text-emerald-200">
                {infoMsg}
              </div>
            )}

            {/* Generated Artwork Preview */}
            {generatedPreview && (
              <div className="p-3 rounded-lg border border-emerald-500/35 bg-neutral-900 flex flex-col sm:flex-row gap-3.5 items-start">
                <div className="w-full sm:w-52 aspect-video rounded-md overflow-hidden border border-neutral-700 bg-black shrink-0">
                  <img
                    src={generatedPreview.dataUrl}
                    alt={generatedPreview.prompt}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <div className="text-xs font-semibold text-white truncate">
                      {generatedPreview.prompt}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-neutral-400 mt-0.5">
                      {generatedPreview.model} · {generatedPreview.width}×{generatedPreview.height} · seed {generatedPreview.seed}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {targetClipForPreview && (
                      <button
                        type="button"
                        onClick={async () => {
                          const blob = await dataUrlToBlob(generatedPreview.dataUrl);
                          await attachBlobToClip(
                            targetClipForPreview.id,
                            blob,
                            `AI art (${generatedPreview.model})`
                          );
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-neutral-950 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Attach to &ldquo;{targetClipForPreview.name.slice(0, 18)}&rdquo;</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAddPreviewAsNewClip}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/40 text-xs font-medium text-sky-100 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add as New Clip</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPreview}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-neutral-100 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Shared Anchor & Batch Controls Strip */}
          <div className="px-5 py-3 border-b border-neutral-800 bg-neutral-900/80 space-y-2.5">
            <div className="flex flex-col md:flex-row md:items-end gap-3">
              <div className="flex-1 min-w-0">
                <label htmlFor="character-anchor-input" className="block text-xs font-medium text-neutral-300 mb-1">
                  Shared Character &amp; Style Anchor (included in every AI Art shot generation)
                </label>
                <input
                  id="character-anchor-input"
                  type="text"
                  value={anchor}
                  onChange={(e) => setAnchor(e.target.value)}
                  placeholder="Describe main character, colors, lighting & art style..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleEnhanceAllScenes}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-amber-200 whitespace-nowrap transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Animate All Shots</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyAllPrompts}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-neutral-200 text-xs font-semibold text-neutral-950 whitespace-nowrap transition-colors"
                >
                  {copiedKey === 'all' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copied All</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy All Prompts</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3 text-neutral-400">
                <span>External free tools:</span>
                {FREE_IMAGE_PLATFORMS.map((p) => (
                  <a
                    key={p.id}
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium whitespace-nowrap"
                    title={p.tip}
                  >
                    <span>{p.name}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>

              <div className="text-[11px] font-mono tabular-nums text-neutral-400">
                {enhancedStats.count} / {enhancedStats.total} shots upgraded
                {enhancedStats.totalBytes > 0 && ` · ${formatBytesCompact(enhancedStats.totalBytes)} stored`}
              </div>
            </div>
          </div>

          {/* Scene Cards List */}
          <div className="p-5 space-y-3">
            {project.videoClips.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-500">
                No video clips on the timeline yet. Generate AI art above and click &ldquo;Add as New Clip&rdquo;, or build a storyboard first.
              </div>
            ) : (
              project.videoClips.map((clip, idx) => {
                const promptText = buildSceneImagePrompt(clip, {
                  aspectRatio: project.aspectRatio,
                  characterAnchor: anchor,
                  sceneNumber: idx + 1,
                  totalScenes: project.videoClips.length,
                });
                const isSelectedPaste = activePasteTargetId === clip.id;
                const isDragOver = dragOverClipId === clip.id;
                const isGeneratingThis = generatingTarget === clip.id;

                return (
                  <div
                    key={clip.id}
                    onClick={() => setActivePasteTargetId(clip.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverClipId(clip.id);
                    }}
                    onDragLeave={() => setDragOverClipId((cur) => (cur === clip.id ? null : cur))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverClipId(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file && file.type.startsWith('image/')) {
                        attachBlobToClip(clip.id, file);
                      }
                    }}
                    className={`grid grid-cols-1 md:grid-cols-12 gap-3.5 p-3.5 rounded-lg border transition-colors ${
                      isDragOver
                        ? 'bg-emerald-950/25 border-emerald-400'
                        : isSelectedPaste
                        ? 'bg-neutral-950 border-neutral-600'
                        : 'bg-neutral-950/70 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    {/* Thumbnail / Drop Slot */}
                    <div className="md:col-span-3 flex flex-col gap-1.5">
                      <div className="aspect-video w-full rounded-md overflow-hidden border border-neutral-800 bg-neutral-900 flex items-center justify-center relative">
                        {clip.customImageData ? (
                          <img
                            src={clip.customImageData}
                            alt={clip.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center px-2">
                            <ImageIcon className="w-5 h-5 text-neutral-600 mx-auto mb-1" />
                            <span className="text-[11px] text-neutral-500 block">
                              Click Generate or Drop
                            </span>
                          </div>
                        )}
                        {(busyClipId === clip.id || isGeneratingThis) && (
                          <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-1 text-[11px] text-white font-medium px-2 text-center">
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                            <span>{isGeneratingThis ? 'Generating...' : 'Optimizing...'}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-400">
                        <span>
                          Shot {idx + 1} · {clip.startTime.toFixed(1)}s–{(clip.startTime + clip.duration).toFixed(1)}s
                        </span>
                        {clip.customImageData && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateClip(clip.id, { customImageData: undefined });
                            }}
                            className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                            title="Remove custom image and revert to procedural preview"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Prompt & Controls */}
                    <div className="md:col-span-9 flex flex-col justify-between gap-2.5 min-w-0">
                      <div className="min-w-0">
                        <h3 className="text-xs font-semibold text-white truncate">{clip.name}</h3>
                        <p className="text-[11px] text-neutral-400 line-clamp-2 mt-0.5 leading-relaxed">
                          {promptText}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={Boolean(generatingTarget)}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePasteTargetId(clip.id);
                            runBuiltInGeneration(clip.id, clip.prompt || clip.name, clip.seed, clip.id);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-xs font-semibold text-neutral-950 whitespace-nowrap transition-colors"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>{isGeneratingThis ? 'Generating...' : 'Generate AI Art'}</span>
                        </button>

                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-medium text-emerald-200 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) attachBlobToClip(clip.id, file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClipboardButtonPaste(clip.id);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-medium text-sky-300 whitespace-nowrap transition-colors"
                        >
                          <ClipboardPaste className="w-3.5 h-3.5" />
                          <span>Paste</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(clip.id, promptText);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-medium text-neutral-200 whitespace-nowrap transition-colors"
                        >
                          {copiedKey === clip.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Prompt</span>
                            </>
                          )}
                        </button>

                        <select
                          aria-label={`Camera motion for ${clip.name}`}
                          defaultValue=""
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            if (!e.target.value) return;
                            const preset = getCameraMotionPreset(e.target.value as CameraMotionPresetId);
                            updateClip(clip.id, { kenBurns: preset.kenBurns });
                          }}
                          className="bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500"
                        >
                          <option value="" disabled>
                            Motion Preset
                          </option>
                          {CAMERA_MOTION_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Atmosphere overlay for ${clip.name}`}
                          value={clip.imageAtmosphere || 'none'}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            updateClip(clip.id, {
                              imageAtmosphere: e.target.value as ImageAtmosphereType,
                              imageAtmosphereIntensity: clip.imageAtmosphereIntensity ?? 0.65,
                            })
                          }
                          className="bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500"
                        >
                          {IMAGE_ATMOSPHERE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-neutral-800 bg-neutral-900 text-xs">
          <span className="text-neutral-400">
            Free community AI art (no API key or paid billing) · Generated frames are compressed locally and auto-saved.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 font-semibold whitespace-nowrap transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
