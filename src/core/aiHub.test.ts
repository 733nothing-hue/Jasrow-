import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_PROVIDERS,
  AI_PROVIDER_IDS,
  buildCompanionPromptPack,
  buildHubCacheKey,
  buildProjectFromMergedPlan,
  mergeProviderResults,
  parseProviderOutput,
  readHubCacheEntry,
  sanitizeProviderList,
  SimpleStorage,
  writeHubCacheEntry,
} from './aiHub';
import type { AIProviderResult } from '../types/aiHub';

function createMemoryStorage(): SimpleStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('AI providers use HTTPS official web companion URLs and sanitize invalid provider lists', () => {
  for (const id of AI_PROVIDER_IDS) {
    assert.ok(AI_PROVIDERS[id].webUrl.startsWith('https://'));
  }

  assert.deepEqual(sanitizeProviderList(['gemini', 'invalid', 'claude', 'gemini']), ['gemini', 'claude']);
  assert.deepEqual(sanitizeProviderList(['bad_only']), ['gemini', 'chatgpt', 'claude']);
  assert.deepEqual(sanitizeProviderList(null), ['gemini', 'chatgpt', 'claude']);
});

test('buildCompanionPromptPack assigns distinct specialist roles in parallel_roles mode', () => {
  const pack = buildCompanionPromptPack({
    prompt: 'Shree Krishna rising over Kurukshetra at dawn',
    duration: 60,
    style: 'anime_manga',
    aspectRatio: '16:9',
    mode: 'parallel_roles',
  });

  assert.equal(pack.gemini.role, 'visual_director');
  assert.equal(pack.chatgpt.role, 'dialogue_hook_writer');
  assert.equal(pack.claude.role, 'continuity_critic');
  assert.ok(pack.gemini.promptText.includes('Kurukshetra'));
  assert.ok(pack.chatgpt.promptText.includes('overlayText'));
  assert.ok(pack.claude.promptText.includes('continuityNotes'));
});

test('parseProviderOutput parses raw JSON, markdown fenced JSON, and plain text outlines', () => {
  const fenced = `Here is your storyboard!
\`\`\`json
{
  "title": "Dawn of Dharma",
  "hookLine": "WHEN SHADOWS RISE",
  "audioTrack": { "synthType": "krishna_bansuri" },
  "scenes": [
    { "title": "Vrindavan", "visualDescription": "Moonlit Yamuna", "generatorType": "anime_krishna_vrindavan", "duration": 10, "overlayText": "THE FLUTE CALLS" },
    { "title": "Sudarshan", "visualDescription": "Spinning chakra", "generatorType": "anime_krishna_chakra", "duration": 10, "transitionOut": "zoom_blur" }
  ]
}
\`\`\``;

  const parsedFenced = parseProviderOutput(fenced, 20);
  assert.ok(parsedFenced);
  assert.equal(parsedFenced.title, 'Dawn of Dharma');
  assert.equal(parsedFenced.scenes?.length, 2);
  assert.equal(parsedFenced.audioTrack?.synthType, 'krishna_bansuri');

  const bulleted = `1. Opening Sky: Golden clouds drift over sacred hills
2. Chariot Charge: Speed lines erupt across Kurukshetra
3. Cosmic Finale: Divine mandala fills the screen`;

  const parsedPlain = parseProviderOutput(bulleted, 30);
  assert.ok(parsedPlain);
  assert.equal(parsedPlain.scenes?.length, 3);
  assert.equal(parsedPlain.scenes?.[0].title, 'Opening Sky');
  assert.equal(parsedPlain.scenes?.[0].duration, 10);
});

test('mergeProviderResults combines Gemini, ChatGPT, and Claude strengths and normalizes total duration', () => {
  const results: AIProviderResult[] = [
    {
      providerId: 'gemini',
      status: 'success',
      source: 'server_api',
      role: 'visual_director',
      storyboard: {
        title: 'Gemini Draft',
        scenes: [
          { title: 'Act 1: Vrindavan', visualDescription: 'Moonlit river', generatorType: 'anime_krishna_vrindavan', duration: 3 },
          { title: 'Act 2: Kurukshetra', visualDescription: 'Storm clouds', generatorType: 'anime_krishna_chakra', duration: 3 },
          { title: 'Act 3: Vishwaroopa', visualDescription: 'Lotus mandala', generatorType: 'anime_krishna_vishwaroopa', duration: 4 },
        ],
      },
    },
    {
      providerId: 'chatgpt',
      status: 'success',
      source: 'free_web_paste',
      role: 'dialogue_hook_writer',
      storyboard: {
        title: 'Shree Krishna: Eternal Light',
        hookLine: 'ONE MELODY CHANGED DESTINY',
        scenes: [
          { title: 'Act 1', visualDescription: '', generatorType: '', duration: 5, overlayText: 'SILENCE BEFORE STORM', transitionOut: 'light_leak' },
          { title: 'Act 2', visualDescription: '', generatorType: '', duration: 5, overlayText: 'IGNITE THE CHAKRA', transitionOut: 'whip_pan' },
        ],
      },
    },
    {
      providerId: 'claude',
      status: 'success',
      source: 'free_web_paste',
      role: 'continuity_critic',
      storyboard: {
        continuityNotes: ['Keep cyan rim glow consistent on peacock feather'],
        audioTrack: { synthType: 'krishna_bansuri' },
        scenes: [
          { title: 'Act 1', visualDescription: '', generatorType: '', duration: 5, colorGrade: 'sunset_gold' },
          { title: 'Act 2', visualDescription: '', generatorType: '', duration: 5, colorGrade: 'teal_orange' },
        ],
      },
    },
  ];

  const merged = mergeProviderResults(results, 'Shree Krishna anime', 60, 'anime_manga');
  assert.ok(merged);
  assert.equal(merged.storyboard.title, 'Shree Krishna: Eternal Light');
  assert.equal(merged.audioSynth, 'krishna_bansuri');
  assert.deepEqual(merged.contributors, ['gemini', 'chatgpt', 'claude']);
  assert.equal(merged.storyboard.scenes[0].overlayText, 'ONE MELODY CHANGED DESTINY');
  assert.equal(merged.storyboard.scenes[1].overlayText, 'IGNITE THE CHAKRA');
  assert.equal(merged.storyboard.scenes[0].colorGrade, 'sunset_gold');
  assert.equal(merged.storyboard.scenes[1].colorGrade, 'teal_orange');
  assert.ok(merged.continuityNotes.some((n) => n.includes('peacock feather')));

  const totalDur = merged.storyboard.scenes.reduce((acc, s) => acc + s.duration, 0);
  assert.ok(Math.abs(totalDur - 60) < 0.05, `Expected ~60s, got ${totalDur}`);

  const project = buildProjectFromMergedPlan(merged, {
    duration: 60,
    style: 'anime_manga',
    aspectRatio: '16:9',
  });
  assert.equal(project.duration, 60);
  assert.equal(project.videoClips.length, 3);
  assert.equal(project.audioClips[0].synthType, 'krishna_bansuri');
});

test('Hub cache stores, normalizes keys, and respects failure filtering', () => {
  const storage = createMemoryStorage();
  const keyA = buildHubCacheKey({
    prompt: '  Neon   Tokyo Rain ',
    duration: 15,
    style: 'cyberpunk_neon',
    providers: ['claude', 'gemini'],
    mode: 'parallel_roles',
  });
  const keyB = buildHubCacheKey({
    prompt: 'neon tokyo rain',
    duration: 15,
    style: 'cyberpunk_neon',
    providers: ['gemini', 'claude'],
    mode: 'parallel_roles',
  });
  assert.equal(keyA, keyB);

  writeHubCacheEntry(
    keyA,
    [
      {
        providerId: 'gemini',
        status: 'not_configured',
        source: 'server_api',
        role: 'visual_director',
      },
      {
        providerId: 'claude',
        status: 'success',
        source: 'server_api',
        role: 'continuity_critic',
        storyboard: {
          title: 'Cached Tokyo',
          scenes: [{ title: 'Neon Street', visualDescription: 'Rain', generatorType: 'cyber_city', duration: 15 }],
        },
      },
    ],
    storage
  );

  const hit = readHubCacheEntry(keyB, storage);
  assert.ok(hit);
  assert.equal(hit.results.length, 1);
  assert.equal(hit.results[0].providerId, 'claude');
  assert.equal(hit.results[0].source, 'cache');
});
