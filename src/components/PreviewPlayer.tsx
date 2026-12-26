import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize2,
  Grid,
  Monitor,
  Smartphone,
  Square,
  Film,
} from 'lucide-react';
import { Project, AspectRatio, RESOLUTION_PRESETS } from '../types/video';
import { formatTimecode } from '../utils/timelineMath';
import {
  renderClipFrame,
  renderTransition,
  renderTextOverlay,
  renderEffectOverlay,
} from '../engine/canvasRenderers';
import { audioEngine } from '../engine/audioEngine';
import { QualityTier, systemGovernor } from '../core/systemGovernor';

interface PreviewPlayerProps {
  project: Project;
  onUpdateProject: (partial: Partial<Project>) => void;
  onSelectClip: (clipId: string | null) => void;
}

export const PreviewPlayer: React.FC<PreviewPlayerProps> = React.memo(({
  project,
  onUpdateProject,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fromCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mainCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const fromCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const toCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const isMountedRef = useRef(true);

  const [showGuides, setShowGuides] = useState(false);
  const [qualityTier, setQualityTier] = useState<QualityTier>(() => systemGovernor.quality.getCurrentTier());

  // Lazy instantiate offscreen transition canvases & subscribe to governor tier changes
  useEffect(() => {
    isMountedRef.current = true;
    if (!fromCanvasRef.current) {
      fromCanvasRef.current = document.createElement('canvas');
      fromCtxRef.current = fromCanvasRef.current.getContext('2d');
    }
    if (!toCanvasRef.current) {
      toCanvasRef.current = document.createElement('canvas');
      toCtxRef.current = toCanvasRef.current.getContext('2d');
    }

    const unsubscribe = systemGovernor.subscribe((snap) => {
      if (isMountedRef.current) {
        setQualityTier((prev) => (prev === snap.tier ? prev : snap.tier));
      }
    });

    return () => {
      isMountedRef.current = false;
      unsubscribe();
      imageCacheRef.current.forEach((img) => {
        img.onload = null;
        img.onerror = null;
      });
      imageCacheRef.current.clear();
      if (fromCanvasRef.current) {
        fromCanvasRef.current.width = 0;
        fromCanvasRef.current.height = 0;
      }
      if (toCanvasRef.current) {
        toCanvasRef.current.width = 0;
        toCanvasRef.current.height = 0;
      }
    };
  }, []);

  // Update audio playback
  useEffect(() => {
    audioEngine.updatePlayback(project.audioClips, project.currentTime, project.isPlaying);
  }, [project.currentTime, project.isPlaying, project.audioClips]);

  // Main rendering draw function for current timestamp (governed & circuit-protected)
  const drawFrame = useCallback(
    (time: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!systemGovernor.breakers.render.canExecute()) return;

      if (!mainCtxRef.current || mainCtxRef.current.canvas !== canvas) {
        mainCtxRef.current = canvas.getContext('2d', { alpha: false });
      }
      const ctx = mainCtxRef.current;
      if (!ctx) return;

      const tStart = performance.now();
      const width = canvas.width;
      const height = canvas.height;
      const tierCfg = systemGovernor.quality.getCurrentConfig();

      try {
        // 1. Clear background
        ctx.fillStyle = '#0a0a0c';
        ctx.fillRect(0, 0, width, height);

        const fromCanvas = fromCanvasRef.current;
        const toCanvas = toCanvasRef.current;
        if (fromCanvas && (fromCanvas.width !== width || fromCanvas.height !== height)) {
          fromCanvas.width = width;
          fromCanvas.height = height;
          fromCtxRef.current = fromCanvas.getContext('2d');
        }
        if (toCanvas && (toCanvas.width !== width || toCanvas.height !== height)) {
          toCanvas.width = width;
          toCanvas.height = height;
          toCtxRef.current = toCanvas.getContext('2d');
        }

        const fromCtx = fromCtxRef.current;
        const toCtx = toCtxRef.current;

        const handleImageReady = () => {
          if (isMountedRef.current && !isPlayingRef.current) {
            drawFrameRef.current(currentTimeRef.current);
          }
        };

        // 2. Identify active video clip(s)
        const activeClips = project.videoClips.filter(
          (c) => time >= c.startTime && time < c.startTime + c.duration
        );

        if (activeClips.length > 0) {
          const primaryClip = activeClips[0];
          const clipLocalTime = time - primaryClip.startTime;

          // Transition detection
          const nextClip = project.videoClips.find(
            (c) => Math.abs(c.startTime - (primaryClip.startTime + primaryClip.duration)) < 0.1
          );

          const transOut = primaryClip.transitionOut;
          const timeUntilEnd = primaryClip.duration - clipLocalTime;

          if (
            nextClip &&
            transOut &&
            transOut.type !== 'none' &&
            timeUntilEnd <= transOut.duration &&
            fromCtx &&
            toCtx &&
            fromCanvas &&
            toCanvas
          ) {
            const transProgress = 1 - timeUntilEnd / transOut.duration;

            fromCtx.fillStyle = '#000000';
            fromCtx.fillRect(0, 0, width, height);
            renderClipFrame(fromCtx, primaryClip, clipLocalTime, width, height, imageCacheRef.current, handleImageReady);

            toCtx.fillStyle = '#000000';
            toCtx.fillRect(0, 0, width, height);
            const nextLocalTime = time - nextClip.startTime;
            renderClipFrame(toCtx, nextClip, Math.max(0, nextLocalTime), width, height, imageCacheRef.current, handleImageReady);

            renderTransition(ctx, fromCanvas, toCanvas, transProgress, transOut.type, width, height);
          } else {
            renderClipFrame(ctx, primaryClip, clipLocalTime, width, height, imageCacheRef.current, handleImageReady);
          }
        }

        // 3. Render B-Roll & PiP Overlays
        for (const broll of project.brollClips) {
          if (time >= broll.startTime && time < broll.startTime + broll.duration) {
            renderClipFrame(ctx, broll, time - broll.startTime, width, height, imageCacheRef.current, handleImageReady);
          }
        }

        // 4. Render Text & Subtitle Overlays
        for (const textClip of project.textClips) {
          if (time >= textClip.startTime && time < textClip.startTime + textClip.duration) {
            renderTextOverlay(ctx, textClip, time - textClip.startTime, width, height);
          }
        }

        // 5. Render Effect Overlays (skipped automatically only in burnout-protection modes)
        if (tierCfg.enableHeavyEffects) {
          for (const eff of project.effectClips) {
            if (time >= eff.startTime && time < eff.startTime + eff.duration) {
              renderEffectOverlay(ctx, eff, time - eff.startTime, width, height);
            }
          }
        }

        // 6. Draw Rule of Thirds & Center Safe Margins if toggled
        if (showGuides) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.lineWidth = 1;
          const w3 = width / 3;
          const h3 = height / 3;
          ctx.beginPath();
          ctx.moveTo(w3, 0);
          ctx.lineTo(w3, height);
          ctx.moveTo(w3 * 2, 0);
          ctx.lineTo(w3 * 2, height);
          ctx.moveTo(0, h3);
          ctx.lineTo(width, h3);
          ctx.moveTo(0, h3 * 2);
          ctx.lineTo(width, h3 * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 0, 100, 0.4)';
          ctx.beginPath();
          ctx.moveTo(width / 2 - 15, height / 2);
          ctx.lineTo(width / 2 + 15, height / 2);
          ctx.moveTo(width / 2, height / 2 - 15);
          ctx.lineTo(width / 2, height / 2 + 15);
          ctx.stroke();
          ctx.restore();
        }

        systemGovernor.breakers.render.recordSuccess();
      } catch (err) {
        console.error('[PreviewPlayer render error]', err);
        systemGovernor.breakers.render.recordFailure();
      } finally {
        const frameMs = performance.now() - tStart;
        systemGovernor.recordFrame(frameMs);
      }
    },
    [project, showGuides]
  );

  const currentTimeRef = useRef(project.currentTime);
  useEffect(() => {
    currentTimeRef.current = project.currentTime;
  }, [project.currentTime]);

  const isPlayingRef = useRef(project.isPlaying);
  isPlayingRef.current = project.isPlaying;

  const projectRef = useRef(project);
  projectRef.current = project;

  const drawFrameRef = useRef(drawFrame);
  drawFrameRef.current = drawFrame;

  // Re-draw when currentTime or project edits or governor tier change
  useEffect(() => {
    drawFrame(project.currentTime);
  }, [project.currentTime, qualityTier, drawFrame]);

  // Governed playback loop: caps FPS per quality tier & throttles React UI sync to 15fps
  useEffect(() => {
    if (!project.isPlaying) return;

    let animationFrameId: number;
    let lastTime = performance.now();
    let lastDraw = 0;
    let lastUiSync = lastTime;

    const loop = (now: number) => {
      const deltaSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const proj = projectRef.current;
      let nextTime = currentTimeRef.current + deltaSec;

      if (nextTime >= proj.duration) {
        if (proj.loop) {
          nextTime = 0;
        } else {
          nextTime = proj.duration;
          currentTimeRef.current = nextTime;
          drawFrameRef.current(nextTime);
          onUpdateProject({ isPlaying: false, currentTime: nextTime });
          return;
        }
      }

      currentTimeRef.current = nextTime;

      const tierCfg = systemGovernor.quality.getCurrentConfig();
      const minFrameGapMs = 1000 / Math.max(12, Math.min(proj.fps, tierCfg.targetMaxFps));
      if (now - lastDraw >= minFrameGapMs) {
        lastDraw = now;
        drawFrameRef.current(nextTime);
      }

      audioEngine.updatePlayback(proj.audioClips, nextTime, true);

      if (now - lastUiSync >= 66) {
        lastUiSync = now;
        onUpdateProject({ currentTime: nextTime });
      }

      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [project.isPlaying, onUpdateProject]);

  // Keyboard shortcut (Space = play/pause)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        onUpdateProject({ isPlaying: !project.isPlaying });
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        const next = Math.max(0, currentTimeRef.current - (e.shiftKey ? 1 : 1 / project.fps));
        currentTimeRef.current = next;
        onUpdateProject({ currentTime: next });
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        const next = Math.min(project.duration, currentTimeRef.current + (e.shiftKey ? 1 : 1 / project.fps));
        currentTimeRef.current = next;
        onUpdateProject({ currentTime: next });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [project.isPlaying, project.duration, project.fps, onUpdateProject]);

  // Handle aspect ratio change
  const handleAspectChange = (ratio: AspectRatio) => {
    const defaultRes = RESOLUTION_PRESETS[ratio][0];
    onUpdateProject({
      aspectRatio: ratio,
      resolution: defaultRes,
    });
  };

  // Aspect ratio container style calculations
  const getAspectClass = () => {
    switch (project.aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] max-h-[460px]';
      case '1:1':
        return 'aspect-square max-h-[460px]';
      case '4:5':
        return 'aspect-[4/5] max-h-[460px]';
      case '21:9':
        return 'aspect-[21/9] max-h-[340px]';
      case '16:9':
      default:
        return 'aspect-video max-h-[460px]';
    }
  };

  // Adaptive preview buffer dimensions governed by System Governor (export always uses full resolution)
  const adaptiveScale = systemGovernor.quality.getCurrentConfig().previewScale;
  const previewScale = Math.min(1, (960 * adaptiveScale) / Math.max(project.resolution.width, project.resolution.height));
  const previewWidth = Math.max(320, Math.round(project.resolution.width * previewScale));
  const previewHeight = Math.max(240, Math.round(project.resolution.height * previewScale));

  return (
    <div
      ref={containerRef}
      className="flex flex-col h-full bg-neutral-950 border-r border-neutral-800 overflow-hidden select-none"
    >
      {/* Top Preview Status Bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-neutral-900/60 border-b border-neutral-800/80 text-xs text-neutral-400">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-neutral-200">Canvas Preview</span>
          <span className="text-neutral-600">·</span>
          <span className="font-mono tabular-nums text-neutral-300">
            {project.resolution.width}×{project.resolution.height}
          </span>
          <span className="text-neutral-600">·</span>
          <span className="text-neutral-400 font-mono tabular-nums">{project.fps} FPS</span>
          {qualityTier !== 'ultra' && (
            <>
              <span className="text-neutral-600">·</span>
              <span className="text-amber-400 font-mono text-[10px]" title="System Governor automatically reduced preview load to prevent lag">
                Guard: {qualityTier}
              </span>
            </>
          )}
        </div>

        {/* Aspect Ratio Buttons */}
        <div className="flex items-center gap-1 bg-neutral-800/70 p-0.5 rounded-md border border-neutral-700/50">
          <button
            onClick={() => handleAspectChange('16:9')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              project.aspectRatio === '16:9'
                ? 'bg-neutral-700 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="16:9 Landscape / YouTube"
          >
            16:9
          </button>
          <button
            onClick={() => handleAspectChange('9:16')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              project.aspectRatio === '9:16'
                ? 'bg-neutral-700 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="9:16 Vertical / Reels & TikTok"
          >
            9:16
          </button>
          <button
            onClick={() => handleAspectChange('1:1')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              project.aspectRatio === '1:1'
                ? 'bg-neutral-700 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="1:1 Square"
          >
            1:1
          </button>
          <button
            onClick={() => handleAspectChange('21:9')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              project.aspectRatio === '21:9'
                ? 'bg-neutral-700 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="21:9 Cinema Ultrawide"
          >
            21:9
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport Area */}
      <div className="flex-1 flex items-center justify-center p-4 bg-neutral-950/80 overflow-hidden relative">
        <div
          className={`relative rounded-lg overflow-hidden shadow-2xl border border-neutral-800 bg-black flex items-center justify-center ${getAspectClass()}`}
        >
          <canvas
            ref={canvasRef}
            width={previewWidth}
            height={previewHeight}
            className="w-full h-full object-contain block"
          />

          {/* Canvas Floating Playhead Indicator on Hover */}
          {!project.isPlaying && (
            <button
              onClick={() => onUpdateProject({ isPlaying: true })}
              className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center backdrop-blur-sm transition-all hover:scale-105"
              title="Play Video (Spacebar)"
            >
              <Play className="w-6 h-6 ml-1 text-white" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Transport Controls Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-neutral-900 border-t border-neutral-800 shrink-0">
        {/* Left: Timecode Display */}
        <div className="flex items-center gap-2">
          <div className="font-mono text-sm font-semibold tracking-wider text-emerald-400 bg-neutral-950 px-2.5 py-1 rounded border border-neutral-800">
            {formatTimecode(project.currentTime, project.fps)}
          </div>
          <span className="text-neutral-500 font-mono text-xs">/</span>
          <div className="font-mono text-xs text-neutral-400">
            {formatTimecode(project.duration, project.fps)}
          </div>
        </div>

        {/* Center: Playback Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              currentTimeRef.current = 0;
              onUpdateProject({ currentTime: 0 });
            }}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
            title="Jump to Start"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              const next = Math.max(0, currentTimeRef.current - 1);
              currentTimeRef.current = next;
              onUpdateProject({ currentTime: next });
            }}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
            title="Step Back 1s"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => onUpdateProject({ isPlaying: !project.isPlaying })}
            className="p-2.5 bg-white hover:bg-neutral-100 text-neutral-900 rounded-full shadow-md transition-transform active:scale-95 mx-1"
            title={project.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={project.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {project.isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={() => {
              const next = Math.min(project.duration, currentTimeRef.current + 1);
              currentTimeRef.current = next;
              onUpdateProject({ currentTime: next });
            }}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
            title="Step Forward 1s"
          >
            <RotateCcw className="w-3.5 h-3.5 scale-x-[-1]" />
          </button>

          <button
            onClick={() => {
              currentTimeRef.current = project.duration;
              onUpdateProject({ currentTime: project.duration });
            }}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
            title="Jump to End"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Loop, Volume & Display Helpers */}
        <div className="flex items-center gap-2">
          {/* Loop button */}
          <button
            onClick={() => onUpdateProject({ loop: !project.loop })}
            className={`p-1.5 rounded transition-colors ${
              project.loop ? 'text-indigo-400 bg-neutral-800' : 'text-neutral-400 hover:text-white'
            }`}
            title={project.loop ? 'Looping Enabled' : 'Enable Loop'}
          >
            <span className="text-[11px] font-bold font-mono">LOOP</span>
          </button>

          {/* Composition Guides */}
          <button
            onClick={() => setShowGuides(!showGuides)}
            className={`p-1.5 rounded transition-colors ${
              showGuides ? 'text-indigo-400 bg-neutral-800' : 'text-neutral-400 hover:text-white'
            }`}
            title="Toggle Rule of Thirds & Center Grid Guides"
          >
            <Grid className="w-4 h-4" />
          </button>

          {/* Volume slider */}
          <div className="flex items-center gap-1.5 pl-2 border-l border-neutral-800">
            <button
              onClick={() => {
                const newVol = project.volume > 0 ? 0 : 0.8;
                onUpdateProject({ volume: newVol });
                audioEngine.setMasterVolume(newVol);
              }}
              className="text-neutral-400 hover:text-white"
              title={project.volume === 0 ? 'Unmute' : 'Mute'}
            >
              {project.volume === 0 ? (
                <VolumeX className="w-4 h-4 text-neutral-500" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={project.volume}
              aria-label="Master Volume"
              onChange={(e) => {
                const vol = parseFloat(e.target.value);
                onUpdateProject({ volume: vol });
                audioEngine.setMasterVolume(vol);
              }}
              className="w-16 h-1 accent-indigo-500 bg-neutral-800 rounded appearance-none cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
});
