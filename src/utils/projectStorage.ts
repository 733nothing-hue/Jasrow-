import { Project, RESOLUTION_PRESETS } from '../types/video';

export const AUTOSAVE_STORAGE_KEY = 'jarsow_autosave_project_v1';
export const AUTOSAVE_TIMESTAMP_KEY = 'jarsow_autosave_timestamp_v1';
export const AUTOSAVE_INTERVAL_MS = 30_000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveResult {
  ok: boolean;
  savedAt: number | null;
  error?: string;
  recoveredFromQuota?: boolean;
}

export interface LoadedProjectResult {
  project: Project;
  savedAt: number | null;
}

const TRANSIENT_CACHE_KEYS = ['jarsow_aihub_cache_v1'];

function getDefaultStorage(): StorageLike | null {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return window.localStorage;
  }
  return null;
}

/**
 * Strip transient playback state so restored projects open paused and valid.
 */
export function sanitizeProjectForStorage(project: Project): Project {
  return {
    ...project,
    isPlaying: false,
    currentTime: Math.max(0, Math.min(project.duration || 0, Number.isFinite(project.currentTime) ? project.currentTime : 0)),
  };
}

/**
 * Lightweight dirty-check signature so unchanged states do not thrash localStorage every 30s.
 */
export function computeProjectSignature(project: Project): string {
  const vc = project.videoClips.map((c) => `${c.id}:${c.startTime}:${c.duration}:${c.generatorType}:${c.customImageData ? c.customImageData.length : 0}:${c.imageAtmosphere || ''}`).join('|');
  const bc = project.brollClips.map((c) => `${c.id}:${c.startTime}:${c.duration}:${c.customImageData ? c.customImageData.length : 0}`).join('|');
  const tc = project.textClips.map((c) => `${c.id}:${c.startTime}:${c.duration}:${c.text.length}`).join('|');
  const ac = project.audioClips.map((c) => `${c.id}:${c.startTime}:${c.duration}:${c.mute ? 1 : 0}:${c.volume}`).join('|');
  const ec = project.effectClips.map((c) => `${c.id}:${c.startTime}:${c.duration}:${c.intensity}`).join('|');
  return `${project.id}#${project.name}#${project.duration}#${project.fps}#${project.aspectRatio}#${project.resolution.width}x${project.resolution.height}#${vc}#${bc}#${tc}#${ac}#${ec}`;
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && e.message.toLowerCase().includes('quota'))
  );
}

function isValidProjectShape(candidate: unknown): candidate is Project {
  if (!candidate || typeof candidate !== 'object') return false;
  const p = candidate as Record<string, unknown>;
  if (typeof p.id !== 'string' || typeof p.name !== 'string') return false;
  if (typeof p.duration !== 'number' || p.duration <= 0) return false;
  if (!Array.isArray(p.videoClips) || p.videoClips.length === 0) return false;
  if (!Array.isArray(p.textClips) || !Array.isArray(p.audioClips)) return false;
  return true;
}

/**
 * Persist project JSON and timestamp into localStorage safely.
 * Automatically frees transient AI cache and retries once on QuotaExceededError.
 */
export function saveProjectToStorage(
  project: Project,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs: number = Date.now()
): SaveResult {
  if (!storage) {
    return { ok: false, savedAt: null, error: 'Storage unavailable' };
  }

  let serialized = '';
  try {
    const clean = sanitizeProjectForStorage(project);
    serialized = JSON.stringify(clean);
    storage.setItem(AUTOSAVE_STORAGE_KEY, serialized);
    storage.setItem(AUTOSAVE_TIMESTAMP_KEY, String(nowMs));
    return { ok: true, savedAt: nowMs };
  } catch (err: unknown) {
    if (isQuotaExceededError(err) && serialized) {
      try {
        TRANSIENT_CACHE_KEYS.forEach((k) => storage.removeItem(k));
        storage.setItem(AUTOSAVE_STORAGE_KEY, serialized);
        storage.setItem(AUTOSAVE_TIMESTAMP_KEY, String(nowMs));
        return { ok: true, savedAt: nowMs, recoveredFromQuota: true };
      } catch (retryErr: unknown) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : 'Storage quota exceeded';
        return { ok: false, savedAt: null, error: retryMsg };
      }
    }
    const message = err instanceof Error ? err.message : 'Failed to save project';
    return { ok: false, savedAt: null, error: message };
  }
}

/**
 * Restore auto-saved project from localStorage if valid.
 */
export function loadProjectFromStorage(
  storage: StorageLike | null = getDefaultStorage()
): LoadedProjectResult | null {
  if (!storage) return null;

  try {
    const raw = storage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isValidProjectShape(parsed)) {
      return null;
    }

    const fallbackResolution = RESOLUTION_PRESETS[parsed.aspectRatio]?.[0] || RESOLUTION_PRESETS['16:9'][0];
    const normalized: Project = {
      ...parsed,
      isPlaying: false,
      brollClips: Array.isArray(parsed.brollClips) ? parsed.brollClips : [],
      effectClips: Array.isArray(parsed.effectClips) ? parsed.effectClips : [],
      resolution:
        parsed.resolution && parsed.resolution.width > 0 && parsed.resolution.height > 0
          ? parsed.resolution
          : fallbackResolution,
      currentTime: Math.max(0, Math.min(parsed.duration, parsed.currentTime || 0)),
    };

    const rawTimestamp = storage.getItem(AUTOSAVE_TIMESTAMP_KEY);
    const parsedTs = rawTimestamp ? Number(rawTimestamp) : NaN;

    return {
      project: normalized,
      savedAt: Number.isFinite(parsedTs) ? parsedTs : null,
    };
  } catch {
    return null;
  }
}

/**
 * Remove saved auto-save snapshot.
 */
export function clearSavedProject(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(AUTOSAVE_STORAGE_KEY);
    storage.removeItem(AUTOSAVE_TIMESTAMP_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
