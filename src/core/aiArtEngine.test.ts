import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAIArtPrompt,
  buildPollinationsImageUrl,
  computeAspectDimensions,
  filterSafeHordeModels,
  isValidHordeJobId,
  sanitizeArtSeed,
  validateArtGenerateRequest,
  validateSafeImageHost,
} from './aiArtEngine';

test('filterSafeHordeModels strips NSFW and zero-worker models and prioritizes anime models', () => {
  const models = filterSafeHordeModels([
    { name: 'WAI-NSFW-illustrious-SDXL', count: 10, eta: 5, type: 'image' },
    { name: 'AbyssOrangeMix-AfterDark', count: 6, eta: 2, type: 'image' },
    { name: 'Offline Anime', count: 0, eta: 0, type: 'image' },
    { name: 'Flat-2D Animerge', count: 4, eta: 10, type: 'image' },
    { name: 'Anything v5', count: 3, eta: 4, type: 'image' },
    { name: 'Custom Anime Mix', count: 9, eta: 8, type: 'image' },
  ]);

  assert.equal(models.some((m) => /nsfw|afterdark/i.test(m.name)), false);
  assert.equal(models.some((m) => m.name === 'Offline Anime'), false);
  assert.equal(models[0].name, 'Flat-2D Animerge');
  assert.equal(models[0].recommended, true);
  assert.equal(models.some((m) => m.name === 'Custom Anime Mix'), true);
});

test('computeAspectDimensions respects Pollinations and AI Horde size constraints', () => {
  const pollWide = computeAspectDimensions('16:9', 'pollinations');
  assert.ok(pollWide.width * pollWide.height <= 768 * 768);
  assert.ok(pollWide.width > pollWide.height);

  const hordeWide = computeAspectDimensions('16:9', 'aihorde');
  assert.equal(hordeWide.width % 64, 0);
  assert.equal(hordeWide.height % 64, 0);

  const hordePortrait = computeAspectDimensions('9:16', 'aihorde');
  assert.ok(hordePortrait.height > hordePortrait.width);
});

test('validateArtGenerateRequest validates prompts, seeds, engines, and rejects unsafe models', () => {
  assert.equal(validateArtGenerateRequest({ prompt: 'hi' }).ok, false);

  const valid = validateArtGenerateRequest({
    prompt: 'Swordsman unleashing glowing blue tidal slash beneath full moon',
    engine: 'aihorde',
    styleId: 'sakuga_anime',
    aspectRatio: '16:9',
    seed: 12345,
    model: 'WAI-NSFW-illustrious-SDXL',
    characterAnchor: 'black haori with cyan trim',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.engine, 'aihorde');
    assert.equal(valid.seed, 12345);
    assert.equal(valid.model, undefined);
  }

  const prompt = buildAIArtPrompt('Moonlit shrine', 'sakuga_anime', 'silver hair');
  assert.ok(prompt.includes('Moonlit shrine'));
  assert.ok(prompt.includes('silver hair'));
  assert.ok(prompt.includes('no watermark'));

  const url = buildPollinationsImageUrl('Moonlit shrine', { width: 768, height: 432, seed: 42 });
  assert.ok(url.startsWith('https://image.pollinations.ai/prompt/'));
  assert.ok(url.includes('seed=42'));
  assert.ok(url.includes('nologo=true'));
  assert.equal(sanitizeArtSeed(-5) > 0, true);
});

test('validateSafeImageHost and isValidHordeJobId block SSRF targets', () => {
  assert.equal(
    validateSafeImageHost('https://abc123.r2.cloudflarestorage.com/bucket/image.webp'),
    true
  );
  assert.equal(validateSafeImageHost('https://aihorde.net/images/1.webp'), true);
  assert.equal(validateSafeImageHost('http://aihorde.net/images/1.webp'), false);
  assert.equal(validateSafeImageHost('https://127.0.0.1/secret.png'), false);
  assert.equal(validateSafeImageHost('https://localhost:3000/api/health'), false);
  assert.equal(validateSafeImageHost('https://evil.example.com/payload.png'), false);

  assert.equal(isValidHordeJobId('12345678-abcd-4321-efgh-1234567890ab'), true);
  assert.equal(isValidHordeJobId('../admin'), false);
});
