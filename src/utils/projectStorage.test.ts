import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOSAVE_INTERVAL_MS,
  AUTOSAVE_STORAGE_KEY,
  clearSavedProject,
  loadProjectFromStorage,
  saveProjectToStorage,
  StorageLike,
} from './projectStorage';
import { Project, RESOLUTION_PRESETS } from '../types/video';

class MemoryStorage implements StorageLike {
  private data = new Map<string, string>();
  public throwOnSet = false;

  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSet) {
      throw new Error('QuotaExceededError');
    }
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function makeSampleProject(): Project {
  return {
    id: 'proj_test_autosave',
    name: 'Shree Krishna Anime Trailer',
    aspectRatio: '16:9',
    resolution: RESOLUTION_PRESETS['16:9'][0],
    fps: 30,
    duration: 60,
    currentTime: 24.5,
    isPlaying: true,
    loop: true,
    videoClips: [
      {
        id: 'clip_a',
        name: 'Vrindavan Dawn',
        startTime: 0,
        duration: 60,
        layer: 'video',
        prompt: 'Shree Krishna playing Bansuri by Yamuna river',
        generatorType: 'anime_krishna_vrindavan',
        style: 'anime_manga',
        speed: 1,
        volume: 1,
        blendMode: 'source-over',
        transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        keyframes: [],
        transitionIn: { type: 'none', duration: 0.5 },
        transitionOut: { type: 'none', duration: 0.5 },
        colorGrade: 'sunset_gold',
        filterSettings: {
          brightness: 1,
          contrast: 1.1,
          saturation: 1.25,
          blur: 0,
          hueRotate: 0,
          sepia: 0,
          invert: 0,
          vignette: 0.25,
          filmGrain: 0.08,
        },
        chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.12, smoothness: 0.05 },
        kenBurns: {
          enabled: true,
          startScale: 1,
          endScale: 1.1,
          startPanX: 0,
          endPanX: 0,
          startPanY: 0,
          endPanY: 0,
        },
        seed: 108,
      },
    ],
    brollClips: [],
    textClips: [],
    audioClips: [],
    effectClips: [],
    selectedClipId: 'clip_a',
    selectedLayer: 'video',
    timelineZoom: 18,
    snapToGrid: true,
    volume: 0.8,
  };
}

test('Auto-save interval constant is 30 seconds', () => {
  assert.equal(AUTOSAVE_INTERVAL_MS, 30_000);
});

test('Saves and restores project state with playback paused on restore', () => {
  const storage = new MemoryStorage();
  const project = makeSampleProject();
  const timestamp = 1_700_000_000_000;

  const saveRes = saveProjectToStorage(project, storage, timestamp);
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.savedAt, timestamp);

  const loaded = loadProjectFromStorage(storage);
  assert.ok(loaded);
  assert.equal(loaded.savedAt, timestamp);
  assert.equal(loaded.project.id, project.id);
  assert.equal(loaded.project.name, 'Shree Krishna Anime Trailer');
  assert.equal(loaded.project.duration, 60);
  assert.equal(loaded.project.currentTime, 24.5);
  assert.equal(loaded.project.isPlaying, false);
  assert.equal(loaded.project.videoClips[0].generatorType, 'anime_krishna_vrindavan');
});

test('Handles corrupt JSON or invalid project data gracefully', () => {
  const storage = new MemoryStorage();
  storage.setItem(AUTOSAVE_STORAGE_KEY, '{corrupt json');
  assert.equal(loadProjectFromStorage(storage), null);

  storage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify({ id: 'x', videoClips: [] }));
  assert.equal(loadProjectFromStorage(storage), null);
});

test('Handles storage write errors gracefully without throwing', () => {
  const storage = new MemoryStorage();
  storage.throwOnSet = true;
  const res = saveProjectToStorage(makeSampleProject(), storage);
  assert.equal(res.ok, false);
  assert.match(res.error || '', /QuotaExceededError/);
});

test('Clears saved project cleanly', () => {
  const storage = new MemoryStorage();
  saveProjectToStorage(makeSampleProject(), storage);
  assert.ok(loadProjectFromStorage(storage));

  clearSavedProject(storage);
  assert.equal(loadProjectFromStorage(storage), null);
});
