import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTimecode,
  timecodeToSeconds,
  clampClip,
  splitClipAtTime,
  applyEasing,
  interpolateKeyframes,
  findNextSnapPoint,
  colorGradeToCanvasFilter,
  computeKenBurnsCoverScale,
} from './timelineMath';
import { VideoClip, Keyframe, Transform } from '../types/video';

test('formatTimecode formats seconds to HH:MM:SS:FF accurately at 30fps', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00:00');
  assert.equal(formatTimecode(1.5, 30), '00:00:01:15');
  assert.equal(formatTimecode(65.1, 30), '00:01:05:03');
  assert.equal(formatTimecode(3661, 30), '01:01:01:00');
});

test('timecodeToSeconds inverts formatTimecode accurately', () => {
  const seconds = 75.5;
  const tc = formatTimecode(seconds, 30);
  const back = timecodeToSeconds(tc, 30);
  assert.ok(Math.abs(back - seconds) < 0.05);
});

test('clampClip prevents clips from overflowing project duration or having negative start', () => {
  const result = clampClip(-5, 10, 60);
  assert.equal(result.startTime, 0);
  assert.equal(result.duration, 10);

  const overflow = clampClip(55, 20, 60);
  assert.equal(overflow.startTime, 55);
  assert.equal(overflow.duration, 5); // clamped to 60 - 55 = 5
});

test('splitClipAtTime splits a clip cleanly into two valid subclips', () => {
  const dummyClip: VideoClip = {
    id: 'clip1',
    name: 'Intro Scene',
    startTime: 2,
    duration: 10,
    layer: 'video',
    prompt: 'cyberpunk street',
    generatorType: 'cyber_city',
    style: 'cyberpunk_neon',
    speed: 1,
    volume: 1,
    blendMode: 'source-over',
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    keyframes: [],
    transitionIn: { type: 'none', duration: 0.5 },
    transitionOut: { type: 'none', duration: 0.5 },
    colorGrade: 'normal',
    filterSettings: {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      blur: 0,
      hueRotate: 0,
      sepia: 0,
      invert: 0,
      vignette: 0,
      filmGrain: 0,
    },
    chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.1, smoothness: 0.05 },
    kenBurns: { enabled: false, startScale: 1, endScale: 1.2, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
    seed: 42,
  };

  const splitResult = splitClipAtTime(dummyClip, 6);
  assert.ok(splitResult !== null);
  const [partA, partB] = splitResult;

  assert.equal(partA.startTime, 2);
  assert.equal(partA.duration, 4); // 6 - 2 = 4
  assert.equal(partB.startTime, 6);
  assert.equal(partB.duration, 6); // 12 - 6 = 6
  assert.equal(partA.duration + partB.duration, dummyClip.duration);
});

test('splitClipAtTime returns null when split time is outside clip bounds', () => {
  const dummyClip: VideoClip = {
    id: 'clip1',
    name: 'Intro Scene',
    startTime: 2,
    duration: 5,
    layer: 'video',
    prompt: 'space nebula',
    generatorType: 'space_nebula',
    style: 'cinematic_photoreal',
    speed: 1,
    volume: 1,
    blendMode: 'source-over',
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    keyframes: [],
    transitionIn: { type: 'none', duration: 0.5 },
    transitionOut: { type: 'none', duration: 0.5 },
    colorGrade: 'normal',
    filterSettings: {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      blur: 0,
      hueRotate: 0,
      sepia: 0,
      invert: 0,
      vignette: 0,
      filmGrain: 0,
    },
    chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.1, smoothness: 0.05 },
    kenBurns: { enabled: false, startScale: 1, endScale: 1.2, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
    seed: 42,
  };

  assert.equal(splitClipAtTime(dummyClip, 1), null); // before
  assert.equal(splitClipAtTime(dummyClip, 8), null); // after
  assert.equal(splitClipAtTime(dummyClip, 2.05), null); // too close to start edge
});

test('applyEasing correctly calculates boundary and midpoint curves', () => {
  assert.equal(applyEasing(0, 'easeInOut'), 0);
  assert.equal(applyEasing(1, 'easeInOut'), 1);
  assert.equal(applyEasing(0.5, 'easeInOut'), 0.5);
});

test('interpolateKeyframes calculates in-between values smoothly', () => {
  const defaultTransform: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
  const keyframes: Keyframe[] = [
    { time: 0, transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
    { time: 2, transform: { x: 100, y: 50, scale: 2, rotation: 90, opacity: 0.5 } },
  ];

  const atStart = interpolateKeyframes(keyframes, 0, defaultTransform);
  assert.equal(atStart.x, 0);
  assert.equal(atStart.scale, 1);

  const atEnd = interpolateKeyframes(keyframes, 2, defaultTransform);
  assert.equal(atEnd.x, 100);
  assert.equal(atEnd.scale, 2);

  const atMid = interpolateKeyframes(keyframes, 1, defaultTransform);
  assert.equal(atMid.x, 50);
  assert.equal(atMid.scale, 1.5);
});

test('findNextSnapPoint identifies closest point within threshold', () => {
  const points = [0, 5, 10, 15, 20];
  assert.equal(findNextSnapPoint(5.08, points, 0.2), 5);
  assert.equal(findNextSnapPoint(7.5, points, 0.2), 7.5); // beyond threshold
});

test('colorGradeToCanvasFilter produces valid CSS filter strings for presets', () => {
  const filter = colorGradeToCanvasFilter('teal_orange', {
    brightness: 1,
    contrast: 1,
    saturation: 1,
    blur: 0,
    hueRotate: 0,
    sepia: 0,
    invert: 0,
    vignette: 0,
    filmGrain: 0,
  });
  assert.ok(filter.includes('contrast'));
  assert.ok(filter.includes('saturate'));
  assert.ok(filter.includes('sepia'));

  const neon = colorGradeToCanvasFilter('cyber_neon', {
    brightness: 1,
    contrast: 1,
    saturation: 1,
    blur: 0,
    hueRotate: 0,
    sepia: 0,
    invert: 0,
    vignette: 0,
    filmGrain: 0,
  });
  assert.equal(neon.includes('hue-rotate'), false);
});

test('computeKenBurnsCoverScale guarantees full edge coverage during pans', () => {
  assert.ok(computeKenBurnsCoverScale(1, -0.1, 0, 0.2) >= 1.04);
  assert.ok(computeKenBurnsCoverScale(1, 0.18, -0.05, 0.2) >= 1.072);
  assert.equal(computeKenBurnsCoverScale(1.25, -0.1, 0, 0.2), 1.25);
});
