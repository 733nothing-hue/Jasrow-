import {
  Transform,
  Keyframe,
  VideoClip,
  ColorGradePreset,
  FilterSettings,
} from '../types/video';

/**
 * Format raw seconds to timecode HH:MM:SS:FF
 */
export function formatTimecode(seconds: number, fps: number = 30): string {
  const safeSec = Math.max(0, isNaN(seconds) ? 0 : seconds);
  const totalFrames = Math.round(safeSec * fps);

  const hours = Math.floor(totalFrames / (fps * 3600));
  const remainingAfterHours = totalFrames % (fps * 3600);
  const minutes = Math.floor(remainingAfterHours / (fps * 60));
  const remainingAfterMinutes = remainingAfterHours % (fps * 60);
  const secs = Math.floor(remainingAfterMinutes / fps);
  const frames = remainingAfterMinutes % fps;

  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}:${pad(frames)}`;
}

/**
 * Convert timecode string back to seconds
 */
export function timecodeToSeconds(timecode: string, fps: number = 30): number {
  const parts = timecode.split(':').map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some(isNaN)) {
    return 0;
  }
  const [h, m, s, f] = parts;
  return h * 3600 + m * 60 + s + f / fps;
}

/**
 * Clamp a clip start time and duration so it stays valid within the project
 */
export function clampClip(
  startTime: number,
  duration: number,
  maxProjectDuration: number,
  minDuration: number = 0.5
): { startTime: number; duration: number } {
  const safeStart = Math.max(0, Math.min(startTime, Math.max(0, maxProjectDuration - minDuration)));
  const maxAvailableDuration = Math.max(minDuration, maxProjectDuration - safeStart);
  const safeDuration = Math.max(minDuration, Math.min(duration, maxAvailableDuration));
  return { startTime: safeStart, duration: safeDuration };
}

/**
 * Split a video clip at playhead time into two separate clips
 */
export function splitClipAtTime(
  clip: VideoClip,
  splitTime: number
): [VideoClip, VideoClip] | null {
  const clipEnd = clip.startTime + clip.duration;
  // Must be strictly within clip bounds with a reasonable margin (0.2s)
  if (splitTime <= clip.startTime + 0.2 || splitTime >= clipEnd - 0.2) {
    return null;
  }

  const durationA = splitTime - clip.startTime;
  const durationB = clipEnd - splitTime;

  const clipA: VideoClip = {
    ...clip,
    id: `${clip.id}_partA_${Date.now()}`,
    name: `${clip.name} (Part 1)`,
    duration: durationA,
    transitionOut: { type: 'none', duration: 0.5 },
  };

  const clipB: VideoClip = {
    ...clip,
    id: `${clip.id}_partB_${Date.now() + 1}`,
    name: `${clip.name} (Part 2)`,
    startTime: splitTime,
    duration: durationB,
    transitionIn: { type: 'none', duration: 0.5 },
    seed: clip.seed + 100,
  };

  return [clipA, clipB];
}

/**
 * Apply easing math for smooth motion, camera moves, and transitions
 */
export function applyEasing(
  t: number,
  easing: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'cubic'
): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return clamped;
    case 'easeIn':
      return clamped * clamped;
    case 'easeOut':
      return clamped * (2 - clamped);
    case 'easeInOut':
      return clamped < 0.5
        ? 2 * clamped * clamped
        : -1 + (4 - 2 * clamped) * clamped;
    case 'cubic':
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : (clamped - 1) * (2 * clamped - 2) * (2 * clamped - 2) + 1;
    default:
      return clamped;
  }
}

/**
 * Interpolate transform between keyframes at a given relative clip time
 */
export function interpolateKeyframes(
  keyframes: Keyframe[],
  relativeTime: number,
  defaultTransform: Transform
): Transform {
  if (!keyframes || keyframes.length === 0) {
    return { ...defaultTransform };
  }

  if (keyframes.length === 1) {
    return { ...keyframes[0].transform };
  }

  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  if (relativeTime <= sorted[0].time) {
    return { ...sorted[0].transform };
  }
  if (relativeTime >= sorted[sorted.length - 1].time) {
    return { ...sorted[sorted.length - 1].transform };
  }

  // Find surrounding keyframe pair
  for (let i = 0; i < sorted.length - 1; i++) {
    const k1 = sorted[i];
    const k2 = sorted[i + 1];

    if (relativeTime >= k1.time && relativeTime <= k2.time) {
      const span = k2.time - k1.time;
      const progress = span === 0 ? 0 : (relativeTime - k1.time) / span;
      const eased = applyEasing(progress, 'easeInOut');

      return {
        x: k1.transform.x + (k2.transform.x - k1.transform.x) * eased,
        y: k1.transform.y + (k2.transform.y - k1.transform.y) * eased,
        scale: k1.transform.scale + (k2.transform.scale - k1.transform.scale) * eased,
        rotation: k1.transform.rotation + (k2.transform.rotation - k1.transform.rotation) * eased,
        opacity: k1.transform.opacity + (k2.transform.opacity - k1.transform.opacity) * eased,
      };
    }
  }

  return { ...defaultTransform };
}

/**
 * Convert color grade preset & user adjustments into CSS canvas filter string
 */
export function colorGradeToCanvasFilter(
  preset: ColorGradePreset,
  filters: FilterSettings
): string {
  let brightness = filters.brightness ?? 1;
  let contrast = filters.contrast ?? 1;
  let saturation = filters.saturation ?? 1;
  let sepia = filters.sepia ?? 0;
  let hue = filters.hueRotate ?? 0;
  let invert = filters.invert ?? 0;

  switch (preset) {
    case 'teal_orange':
      contrast *= 1.25;
      saturation *= 1.3;
      sepia += 0.2;
      hue += 10;
      break;
    case 'cyber_neon':
      contrast *= 1.24;
      saturation *= 1.38;
      brightness *= 1.05;
      break;
    case 'film_vintage':
      contrast *= 0.95;
      sepia += 0.35;
      brightness *= 1.05;
      saturation *= 0.85;
      break;
    case 'monochrome_noir':
      saturation = 0;
      contrast *= 1.45;
      brightness *= 0.9;
      break;
    case 'sunset_gold':
      sepia += 0.45;
      saturation *= 1.25;
      hue += 15;
      brightness *= 1.05;
      break;
    case 'bleach_bypass':
      saturation *= 0.4;
      contrast *= 1.5;
      brightness *= 1.1;
      break;
    case 'kodachrome':
      saturation *= 1.35;
      contrast *= 1.2;
      brightness *= 1.0;
      break;
    case 'normal':
    default:
      break;
  }

  const parts = [
    `brightness(${Math.max(0, brightness)})`,
    `contrast(${Math.max(0, contrast)})`,
    `saturate(${Math.max(0, saturation)})`,
    filters.blur > 0 ? `blur(${filters.blur}px)` : '',
    hue !== 0 ? `hue-rotate(${hue}deg)` : '',
    sepia > 0 ? `sepia(${Math.min(1, sepia)})` : '',
    invert > 0 ? `invert(${Math.min(1, invert)})` : '',
  ].filter(Boolean);

  return parts.join(' ');
}

/**
 * Guarantees a frame never exposes empty black canvas borders when panned via Ken Burns or transform offset.
 */
export function computeKenBurnsCoverScale(
  baseScale: number,
  panXNormalized: number,
  panYNormalized: number,
  panFactor: number = 0.2
): number {
  const safeBase = Math.max(0.1, Number.isFinite(baseScale) ? baseScale : 1);
  const absOffsetX = Math.abs(Number.isFinite(panXNormalized) ? panXNormalized : 0) * panFactor;
  const absOffsetY = Math.abs(Number.isFinite(panYNormalized) ? panYNormalized : 0) * panFactor;
  const minCover = 1 + 2 * Math.max(absOffsetX, absOffsetY) + 0.01;
  return Number(Math.max(safeBase, minCover).toFixed(4));
}

/**
 * Snap playhead or clip position to clip boundaries
 */
export function findNextSnapPoint(
  candidateTime: number,
  snapPoints: number[],
  threshold: number = 0.2
): number {
  let closest = candidateTime;
  let minDiff = threshold;

  for (const point of snapPoints) {
    const diff = Math.abs(candidateTime - point);
    if (diff < minDiff) {
      minDiff = diff;
      closest = point;
    }
  }

  return closest;
}
