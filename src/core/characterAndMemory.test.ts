import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCharacterToClip,
  auditProjectCharacterConsistency,
  compileCharacterShotPrompt,
  DEFAULT_CHARACTERS,
  detectLockedCharacterName,
  duplicateCharacterSheet,
  exportCharacterBibleMarkdown,
  scoreCharacterConsistency,
} from './characterStudio';
import {
  buildBackupBundle,
  formatStorageBytes,
  parseBackupBundle,
} from './persistentMemory';
import { buildSakugaTrailerProject } from './sakugaArtistSystem';

test('Default characters exist with high consistency scores', () => {
  assert.ok(DEFAULT_CHARACTERS.length >= 2);
  for (const char of DEFAULT_CHARACTERS) {
    const report = scoreCharacterConsistency(char);
    assert.ok(report.score >= 85, `Expected ${char.name} to be Locked/high score, got ${report.score}`);
    assert.equal(report.label, 'Locked');
  }
});

test('compileCharacterShotPrompt preserves identity lock, seed, outfit, palette, and negative rules', () => {
  const krishna = DEFAULT_CHARACTERS[0];
  const prompt = compileCharacterShotPrompt(krishna, 'Playing bansuri by moonlit Yamuna river', {
    aspectRatio: '16:9',
  });
  assert.ok(prompt.includes(`CHARACTER LOCK: ${krishna.name}`));
  assert.ok(prompt.includes(`SEED: ${krishna.seed}`));
  assert.ok(prompt.includes('Playing bansuri by moonlit Yamuna river'));
  assert.ok(prompt.includes(krishna.colorPalette[0]));
  assert.ok(prompt.includes('Do NOT include:'));
});

test('applyCharacterToClip ties clip seed deterministically and embeds locked prompt', () => {
  const project = buildSakugaTrailerProject({ duration: 20 });
  const char = DEFAULT_CHARACTERS[1];
  const updated = applyCharacterToClip(project.videoClips[0], char, '16:9');
  assert.ok(updated.prompt.includes(char.name));
  assert.ok(updated.seed >= char.seed && updated.seed < char.seed + 97);
});

test('exportCharacterBibleMarkdown produces complete turnaround specification', () => {
  const md = exportCharacterBibleMarkdown(DEFAULT_CHARACTERS[1]);
  assert.ok(md.includes('# Character Bible:'));
  assert.ok(md.includes('## Locked Visual Traits'));
  assert.ok(md.includes('## Turnaround Reference Prompt'));
});

test('Backup bundle round-trips project, characters, and rejects invalid schemas', () => {
  const project = buildSakugaTrailerProject({ duration: 30 });
  const bundle = buildBackupBundle({
    activeProject: project,
    checkpoints: [],
    characters: DEFAULT_CHARACTERS,
    tasks: [],
    nowMs: 1700000005000,
  });

  const parsed = parseBackupBundle(JSON.stringify(bundle));
  assert.ok(parsed);
  assert.equal(parsed?.schema, 'jarsow_vault_backup_v1');
  assert.equal(parsed?.activeProject?.id, project.id);
  assert.equal(parsed?.characters.length, DEFAULT_CHARACTERS.length);

  assert.equal(parseBackupBundle('{"schema":"other"}'), null);
  assert.equal(parseBackupBundle('not json'), null);
  assert.equal(formatStorageBytes(1024 * 1024 * 2.5), '2.5 MB');
});

test('duplicateCharacterSheet clones traits while preserving locked seed', () => {
  const src = DEFAULT_CHARACTERS[0];
  const variant = duplicateCharacterSheet(src, 'Battle Armor', 1700000099999);
  assert.notEqual(variant.id, src.id);
  assert.equal(variant.seed, src.seed);
  assert.ok(variant.name.includes('Battle Armor'));
  assert.notEqual(variant.colorPalette, src.colorPalette);
  assert.deepEqual(variant.colorPalette, src.colorPalette);
});

test('auditProjectCharacterConsistency detects locked character coverage accurately', () => {
  const project = buildSakugaTrailerProject({ duration: 20 });
  const before = auditProjectCharacterConsistency(project.videoClips);
  assert.equal(before.lockedClips, 0);
  assert.equal(before.coveragePercent, 0);

  const lockedFirst = applyCharacterToClip(project.videoClips[0], DEFAULT_CHARACTERS[1], '16:9');
  assert.equal(detectLockedCharacterName(lockedFirst.prompt), DEFAULT_CHARACTERS[1].name);

  const after = auditProjectCharacterConsistency([lockedFirst, ...project.videoClips.slice(1)]);
  assert.equal(after.lockedClips, 1);
  assert.equal(after.unlockedClips, project.videoClips.length - 1);
  assert.ok(after.charactersUsed.includes(DEFAULT_CHARACTERS[1].name));
});

test('Backup bundle round-trips checkpoints and background tasks cleanly', () => {
  const project = buildSakugaTrailerProject({ duration: 15 });
  const cp = {
    id: 'cp_test_1',
    projectId: project.id,
    projectName: project.name,
    label: 'Before Export',
    createdAt: 1700000000000,
    clipCount: project.videoClips.length,
    durationSec: project.duration,
    snapshot: project,
  };
  const task = {
    id: 'task_test_1',
    title: 'Exported trailer',
    kind: 'export_prep' as const,
    status: 'completed' as const,
    progress: 100,
    createdAt: 1700000000000,
    updatedAt: 1700000005000,
  };
  const bundle = buildBackupBundle({
    activeProject: project,
    checkpoints: [cp],
    characters: DEFAULT_CHARACTERS,
    tasks: [task],
    nowMs: 1700000010000,
  });
  const parsed = parseBackupBundle(JSON.stringify(bundle));
  assert.equal(parsed?.checkpoints.length, 1);
  assert.equal(parsed?.checkpoints[0].label, 'Before Export');
  assert.equal(parsed?.tasks.length, 1);
  assert.equal(parsed?.tasks[0].title, 'Exported trailer');
});
