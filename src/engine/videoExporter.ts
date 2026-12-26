import { Project, ExportOptions, GeneratorType } from '../types/video';
import {
  renderClipFrame,
  renderTransition,
  renderTextOverlay,
  renderEffectOverlay,
} from './canvasRenderers';
import {
  buildFrameBatchPlan,
  evaluateThroughput,
  systemGovernor,
  ThroughputEvaluation,
} from '../core/systemGovernor';

export type ExportProgress = {
  currentFrame: number;
  totalFrames: number;
  progressPercent: number;
  fps: number;
  measuredFps?: number;
  etaSeconds?: number;
  status: 'preparing' | 'rendering' | 'encoding' | 'completed' | 'cancelled' | 'error';
  errorMessage?: string;
  blobUrl?: string;
  fileSizeMb?: number;
};

/**
 * Runs a real in-browser offscreen benchmark rendering Sakuga anime frames
 * to measure true device FPS and compare against the 26,100 frames / 3h target.
 */
export async function runThroughputBenchmark(options: {
  width?: number;
  height?: number;
  sampleFrames?: number;
  generatorType?: GeneratorType;
} = {}): Promise<ThroughputEvaluation> {
  const width = options.width ?? 960;
  const height = options.height ?? 540;
  const sampleFrames = Math.max(12, Math.min(90, options.sampleFrames ?? 36));
  const generatorType: GeneratorType = options.generatorType ?? 'sakuga_water_slash';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D Canvas for benchmark');
  }

  const imageCache = new Map<string, HTMLImageElement>();
  const sampleClip = {
    id: 'bench_clip',
    name: 'Benchmark Sakuga Shot',
    startTime: 0,
    duration: 5,
    layer: 'video' as const,
    prompt: 'Sakuga benchmark',
    generatorType,
    style: 'anime_manga' as const,
    speed: 1,
    volume: 1,
    blendMode: 'source-over' as GlobalCompositeOperation,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    keyframes: [],
    transitionIn: { type: 'none' as const, duration: 0 },
    transitionOut: { type: 'none' as const, duration: 0 },
    colorGrade: 'teal_orange' as const,
    filterSettings: {
      brightness: 1,
      contrast: 1.15,
      saturation: 1.25,
      blur: 0,
      hueRotate: 0,
      sepia: 0,
      invert: 0,
      vignette: 0.3,
      filmGrain: 0.08,
    },
    chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
    kenBurns: { enabled: true, startScale: 1, endScale: 1.12, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
    seed: 777,
  };

  // Warm up 2 frames to avoid JIT cold-start skew
  renderClipFrame(ctx, sampleClip, 0.1, width, height, imageCache);
  renderClipFrame(ctx, sampleClip, 0.5, width, height, imageCache);

  const startedAt = performance.now();
  for (let i = 0; i < sampleFrames; i++) {
    renderClipFrame(ctx, sampleClip, (i / 24) % 4.5, width, height, imageCache);
    if (i % 6 === 5) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const elapsedMs = Math.max(1, performance.now() - startedAt);
  const avgMsPerFrame = elapsedMs / sampleFrames;

  imageCache.clear();
  canvas.width = 0;
  canvas.height = 0;

  return systemGovernor.recordBenchmark(avgMsPerFrame);
}

export class VideoExporter {
  private isCancelled: boolean = false;

  public cancel() {
    this.isCancelled = true;
  }

  /**
   * Export video project frame by frame to WebM/MP4 with cooperative chunked scheduling,
   * lazy transition buffers (saves ~66MB VRAM at 4K when unused), and guaranteed cleanup.
   */
  public async exportVideo(
    project: Project,
    options: ExportOptions,
    onProgress: (progress: ExportProgress) => void
  ): Promise<string> {
    this.isCancelled = false;

    const width = options.resolution.width;
    const height = options.resolution.height;
    const fps = options.fps;
    const duration = project.duration;
    const totalFrames = Math.ceil(duration * fps);
    const hasTransitions = project.videoClips.some(
      (c) => c.transitionOut && c.transitionOut.type !== 'none' && c.transitionOut.duration > 0
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not acquire 2D context for export');

    // Only allocate auxiliary transition canvases if transitions actually exist
    let fromCanvas: HTMLCanvasElement | null = null;
    let toCanvas: HTMLCanvasElement | null = null;
    let fromCtx: CanvasRenderingContext2D | null = null;
    let toCtx: CanvasRenderingContext2D | null = null;

    if (hasTransitions) {
      fromCanvas = document.createElement('canvas');
      fromCanvas.width = width;
      fromCanvas.height = height;
      fromCtx = fromCanvas.getContext('2d');

      toCanvas = document.createElement('canvas');
      toCanvas.width = width;
      toCanvas.height = height;
      toCtx = toCanvas.getContext('2d');
    }

    const imageCache = new Map<string, HTMLImageElement>();

    let stream: MediaStream;
    try {
      stream = canvas.captureStream(fps);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`Canvas captureStream unsupported: ${msg}`);
    }

    const mimeTypes = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ];
    const selectedMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    let bitsPerSecond = 8_000_000;
    if (options.quality === 'ultra_4k' || width >= 3840) {
      bitsPerSecond = 28_000_000;
    } else if (options.quality === 'high') {
      bitsPerSecond = 14_000_000;
    }

    const recordedChunks: Blob[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: selectedMime,
        videoBitsPerSecond: bitsPerSecond,
      });
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordedChunks.push(e.data);
    };

    const cleanupResources = () => {
      stream.getTracks().forEach((t) => t.stop());
      imageCache.clear();
      canvas.width = 0;
      canvas.height = 0;
      if (fromCanvas) {
        fromCanvas.width = 0;
        fromCanvas.height = 0;
      }
      if (toCanvas) {
        toCanvas.width = 0;
        toCanvas.height = 0;
      }
    };

    const plan = buildFrameBatchPlan(totalFrames, systemGovernor.quality.getAverageFrameMs() || 20);
    recorder.start(100);

    onProgress({
      currentFrame: 0,
      totalFrames,
      progressPercent: 0,
      fps,
      status: 'rendering',
    });

    const frameInterval = 1 / fps;
    const exportStartMs = performance.now();
    let chunkCounter = 0;

    try {
      for (let frame = 0; frame < totalFrames; frame++) {
        if (this.isCancelled) {
          if (recorder.state !== 'inactive') recorder.stop();
          cleanupResources();
          onProgress({
            currentFrame: frame,
            totalFrames,
            progressPercent: Math.round((frame / totalFrames) * 100),
            fps,
            status: 'cancelled',
          });
          throw new Error('Export cancelled by user');
        }

        const frameTime = frame * frameInterval;

        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        const activeClips = project.videoClips.filter(
          (c) => frameTime >= c.startTime && frameTime < c.startTime + c.duration
        );

        if (activeClips.length > 0) {
          const primaryClip = activeClips[0];
          const clipLocalTime = frameTime - primaryClip.startTime;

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
            renderClipFrame(fromCtx, primaryClip, clipLocalTime, width, height, imageCache);

            toCtx.fillStyle = '#000000';
            toCtx.fillRect(0, 0, width, height);
            const nextLocalTime = frameTime - nextClip.startTime;
            renderClipFrame(toCtx, nextClip, Math.max(0, nextLocalTime), width, height, imageCache);

            renderTransition(ctx, fromCanvas, toCanvas, transProgress, transOut.type, width, height);
          } else {
            renderClipFrame(ctx, primaryClip, clipLocalTime, width, height, imageCache);
          }
        }

        for (const broll of project.brollClips) {
          if (frameTime >= broll.startTime && frameTime < broll.startTime + broll.duration) {
            renderClipFrame(ctx, broll, frameTime - broll.startTime, width, height, imageCache);
          }
        }

        for (const textClip of project.textClips) {
          if (frameTime >= textClip.startTime && frameTime < textClip.startTime + textClip.duration) {
            renderTextOverlay(ctx, textClip, frameTime - textClip.startTime, width, height);
          }
        }

        for (const eff of project.effectClips) {
          if (frameTime >= eff.startTime && frameTime < eff.startTime + eff.duration) {
            renderEffectOverlay(ctx, eff, frameTime - eff.startTime, width, height);
          }
        }

        // Cooperative chunked yield + burnout cooldown
        if ((frame + 1) % plan.chunkSize === 0 || frame === totalFrames - 1) {
          chunkCounter++;
          const elapsedSec = Math.max(0.05, (performance.now() - exportStartMs) / 1000);
          const measuredFps = Number(((frame + 1) / elapsedSec).toFixed(2));
          const remainingFrames = Math.max(0, totalFrames - (frame + 1));
          const etaSeconds = measuredFps > 0 ? Math.round(remainingFrames / measuredFps) : undefined;
          const percent = Math.round(((frame + 1) / totalFrames) * 100);

          onProgress({
            currentFrame: frame + 1,
            totalFrames,
            progressPercent: percent,
            fps,
            measuredFps,
            etaSeconds,
            status: 'rendering',
          });

          const isCooldown = chunkCounter % plan.cooldownEveryChunks === 0;
          await new Promise((r) => setTimeout(r, isCooldown ? plan.cooldownMs : 0));
        }
      }

      onProgress({
        currentFrame: totalFrames,
        totalFrames,
        progressPercent: 99,
        fps,
        status: 'encoding',
      });

      return await new Promise<string>((resolve, reject) => {
        recorder.onstop = () => {
          cleanupResources();
          const blob = new Blob(recordedChunks, { type: selectedMime });
          const blobUrl = URL.createObjectURL(blob);
          const fileSizeMb = parseFloat((blob.size / (1024 * 1024)).toFixed(2));
          const avgMs = Math.max(1, (performance.now() - exportStartMs) / Math.max(1, totalFrames));
          const evalRes = evaluateThroughput(avgMs);

          onProgress({
            currentFrame: totalFrames,
            totalFrames,
            progressPercent: 100,
            fps,
            measuredFps: evalRes.measuredFps,
            etaSeconds: 0,
            status: 'completed',
            blobUrl,
            fileSizeMb,
          });

          resolve(blobUrl);
        };

        recorder.onerror = (e) => {
          cleanupResources();
          reject(e);
        };

        recorder.stop();
      });
    } catch (err) {
      cleanupResources();
      throw err;
    }
  }
}

export const videoExporter = new VideoExporter();
