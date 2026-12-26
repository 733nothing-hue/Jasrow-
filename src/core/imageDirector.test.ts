import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBatchImagePromptSheet,
  buildSceneImagePrompt,
  CAMERA_MOTION_PRESETS,
  computeSafeImageDimensions,
  estimateDataUrlBytes,
  getCameraMotionPreset,
  inferAtmosphereForClip,
  inferDefaultCharacterAnchor,
} from './imageDirector';
import type { VideoClip } from '../types/video';

const sampleKrishnaClip: VideoClip = {
  id: 'clip_k1',
  name: 'Vrindavan: Moonlit Yamuna',
  startTime: 0,
  duration: 6,
  layer: 'video',
  prompt: 'Moonlight shimmers across sacred Yamuna waters beneath peacocks',
  generatorType: 'anime_krishna_vrindavan',
  style: 'anime_manga',
  speed: 1,
  volume: 1,
  blendMode: 'source-over',
  transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
  keyframes: [],
  transitionIn: { type: 'none', duration: 0.5 },
  transitionOut: { type: 'dissolve', duration: 0.5 },
  colorGrade: 'sunset_gold',
  filterSettings: {
    brightness: 1,
    contrast: 1,
    saturation: 1,
    blur: 0,
    hueRotate: 0,
    sepia: 0,
    invert: 0,
    vignette: 0.2,
    filmGrain: 0,
  },
  chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
  kenBurns: { enabled: true, startScale: 1, endScale: 1.15, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
  seed: 42,
};

test('buildSceneImagePrompt includes scene details, anchor, aspect ratio, and clean negative rules', () => {
  const anchor = inferDefaultCharacterAnchor([sampleKrishnaClip]);
  assert.ok(anchor.includes('Shree Krishna'));

  const prompt = buildSceneImagePrompt(sampleKrishnaClip, {
    aspectRatio: '16:9',
    characterAnchor: anchor,
    sceneNumber: 2,
    totalScenes: 12,
  });

  assert.ok(prompt.includes('Shot 2/12'));
  assert.ok(prompt.includes('Vrindavan: Moonlit Yamuna'));
  assert.ok(prompt.includes('16:9'));
  assert.ok(prompt.includes('No text'));
  assert.ok(prompt.includes('no watermark'));
});

test('buildBatchImagePromptSheet numbers clips with time ranges', () => {
  const clip2: VideoClip = {
    ...sampleKrishnaClip,
    id: 'clip_k2',
    name: 'Sudarshan Chakra Ignition',
    startTime: 6,
    duration: 4,
    generatorType: 'anime_krishna_chakra',
    prompt: 'Spinning golden Sudarshan Chakra in storm sky',
  };

  const sheet = buildBatchImagePromptSheet([sampleKrishnaClip, clip2], {
    aspectRatio: '16:9',
    projectName: 'Shree Krishna Trailer',
  });

  assert.ok(sheet.includes('Shree Krishna Trailer'));
  assert.ok(sheet.includes('[Shot 1 | 0.0s-6.0s]'));
  assert.ok(sheet.includes('[Shot 2 | 6.0s-10.0s]'));
});

test('inferAtmosphereForClip maps scene themes cleanly', () => {
  assert.equal(inferAtmosphereForClip(sampleKrishnaClip), 'fireflies');
  assert.equal(
    inferAtmosphereForClip({ generatorType: 'anime_krishna_chakra', prompt: 'battle', name: 'Chakra', style: 'anime_manga' }),
    'embers'
  );
  assert.equal(
    inferAtmosphereForClip({ generatorType: 'anime_krishna_vishwaroopa', prompt: 'cosmic', name: 'Vishwaroopa', style: 'anime_manga' }),
    'divine_rays'
  );
  assert.equal(
    inferAtmosphereForClip({ generatorType: 'cyber_city', prompt: 'neon street', name: 'Tokyo', style: 'cyberpunk_neon' }),
    'rain'
  );
  assert.equal(
    inferAtmosphereForClip({ generatorType: 'anime_action', prompt: 'sword clash', name: 'Action', style: 'anime_manga' }),
    'sakura'
  );
});

test('computeSafeImageDimensions preserves aspect ratio and avoids upscaling', () => {
  assert.deepEqual(computeSafeImageDimensions(1920, 1080, 960), { width: 960, height: 540 });
  assert.deepEqual(computeSafeImageDimensions(640, 360, 1280), { width: 640, height: 360 });
  assert.deepEqual(computeSafeImageDimensions(1080, 1920, 960), { width: 540, height: 960 });
});

test('estimateDataUrlBytes and camera motion presets return valid values', () => {
  const bytes = estimateDataUrlBytes('data:image/webp;base64,AAAA');
  assert.equal(bytes, 3);

  for (const preset of CAMERA_MOTION_PRESETS) {
    assert.equal(preset.kenBurns.enabled, true);
    assert.ok(preset.kenBurns.startScale >= 1);
    assert.ok(preset.kenBurns.endScale >= 1);
  }

  assert.equal(getCameraMotionPreset('hero_pullback').id, 'hero_pullback');
});
