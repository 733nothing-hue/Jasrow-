/**
 * JARSOW Consistent Character Studio Software
 *
 * Manages locked character identity sheets (visual features, outfit, props,
 * exact color hex swatches, locked seed, style anchor, and reference portrait)
 * so every shot prompt and exported Character Bible keeps characters consistent
 * across scenes, episodes, and months of production.
 */

import { AspectRatio, VideoClip } from '../types/video';

export interface CharacterIdentitySheet {
  id: string;
  name: string;
  role: string;
  archetype: string;
  seed: number;
  artStyle: '2d_anime_cel' | 'sakuga_dark_fantasy' | '3d_stylized' | 'cinematic_photoreal';
  hairAndFace: string;
  eyes: string;
  outfit: string;
  propsAndWeapons: string;
  bodyBuild: string;
  personalityVibe: string;
  colorPalette: string[]; // 3-5 hex swatches
  negativeRules: string;
  referenceImageData?: string; // Compressed persistent WebP/JPEG data URL
  createdAt: number;
  updatedAt: number;
}

export const CHARACTER_STORAGE_KEY = 'jarsow_character_vault_v1';

export const DEFAULT_CHARACTERS: CharacterIdentitySheet[] = [
  {
    id: 'char_shree_krishna_01',
    name: 'Shree Krishna',
    role: 'Protagonist · Divine Charioteer',
    archetype: 'Serene Cosmic Hero',
    seed: 108108,
    artStyle: '2d_anime_cel',
    hairAndFace: 'Deep midnight-blue wavy hair tied partially back, serene calm smile, lotus-shaped radiant eyes, golden tilak on forehead',
    eyes: 'Luminous dark sapphire eyes with subtle golden inner catchlight',
    outfit: 'Flowing saffron-gold pitambara silk dhoti and fluttering scarf, ornate golden crown (mukut) with iridescent peacock feather (mor pankh), golden armlets and pearl garlands',
    propsAndWeapons: 'Golden carved bansuri flute; luminous spinning solar Sudarshan Chakra during battle acts',
    bodyBuild: 'Graceful athletic young warrior proportions, noble upright posture',
    personalityVibe: 'Compassionate calm in Vrindavan, awe-inspiring cosmic authority at Kurukshetra',
    colorPalette: ['#1e3a8a', '#fbbf24', '#2dd4bf', '#fef08a'],
    negativeRules: 'No altered skin tone, no missing peacock feather crown, no modern clothes, no extra limbs, no text or watermarks',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'char_dawn_swordsman_01',
    name: 'Kaito (Dawn Blade)',
    role: 'Lead Action Swordsman',
    archetype: 'Relentless Elemental Warrior',
    seed: 424299,
    artStyle: 'sakuga_dark_fantasy',
    hairAndFace: 'Spiky obsidian-black hair with subtle crimson tips, sharp focused jaw, determined eyebrows, thin scar across left cheek',
    eyes: 'High-contrast deep amber eyes with glowing specular reflection in combat',
    outfit: 'Dark charcoal tactical haori cloak patterned with geometric wave trim along the hem over navy battle uniform and wrapped ankle guards',
    propsAndWeapons: 'Dark-forged curved katana emitting indigo water arcs or blazing gold-crimson solar flames',
    bodyBuild: 'Lean agile swordsman build, low coiled combat stance',
    personalityVibe: 'Quiet compassion turning into fierce resolve under moonlight',
    colorPalette: ['#0f172a', '#0ea5e9', '#f97316', '#facc15'],
    negativeRules: 'No costume drift, no generic modern armor, no distorted hands or extra blades, no text, no watermarks',
    createdAt: 1700000000001,
    updatedAt: 1700000000001,
  },
];

function getStylePhrase(artStyle: CharacterIdentitySheet['artStyle']): string {
  switch (artStyle) {
    case 'sakuga_dark_fantasy':
      return 'High-budget theatrical dark fantasy 2D anime key frame, bold crisp ink outlines, dramatic rim lighting, dynamic cel-shading';
    case '3d_stylized':
      return 'High-end stylized 3D anime character render, clean cel-shaded materials, volumetric atmospheric lighting';
    case 'cinematic_photoreal':
      return 'Photorealistic 35mm cinema still, natural skin shading, anamorphic depth of field';
    case '2d_anime_cel':
    default:
      return 'Theatrical 2D hand-drawn anime film frame, clean expressive linework, rich painted background, dramatic cel-shading';
  }
}

export interface ConsistencyReport {
  score: number; // 0..100
  label: 'Locked' | 'Strong' | 'Partial' | 'Weak';
  missing: string[];
}

/**
 * Evaluates how tightly a character sheet locks visual identity against drift.
 */
export function scoreCharacterConsistency(char: CharacterIdentitySheet): ConsistencyReport {
  let score = 0;
  const missing: string[] = [];

  if (char.hairAndFace.trim().length >= 16) score += 20;
  else missing.push('Detailed hair & face');

  if (char.eyes.trim().length >= 10) score += 10;
  else missing.push('Eye color & shape');

  if (char.outfit.trim().length >= 20) score += 20;
  else missing.push('Locked outfit description');

  if (char.propsAndWeapons.trim().length >= 8) score += 10;
  else missing.push('Signature prop / weapon');

  if (char.colorPalette.length >= 3) score += 15;
  else missing.push('At least 3 hex palette swatches');

  if (char.negativeRules.trim().length >= 12) score += 10;
  else missing.push('Negative drift rules');

  if (char.seed > 0) score += 5;
  if (char.referenceImageData) score += 10;
  else missing.push('Reference portrait image');

  const label: ConsistencyReport['label'] =
    score >= 85 ? 'Locked' : score >= 65 ? 'Strong' : score >= 40 ? 'Partial' : 'Weak';

  return { score, label, missing };
}

/**
 * Compiles a strict identity-locked shot prompt for consistent multi-scene generation.
 */
export function compileCharacterShotPrompt(
  char: CharacterIdentitySheet,
  sceneAction: string,
  options: { aspectRatio?: AspectRatio; shotFraming?: string } = {}
): string {
  const aspectRatio = options.aspectRatio ?? '16:9';
  const framing = options.shotFraming ?? 'dynamic cinematic framing';
  const paletteStr = char.colorPalette.join(', ');

  return [
    `[CHARACTER LOCK: ${char.name} | SEED: ${char.seed}]`,
    `Scene Action: ${sceneAction.trim() || 'Heroic standing key visual in atmospheric light'}.`,
    `Framing: ${framing}, ${aspectRatio} aspect ratio.`,
    `Identity (MUST STAY IDENTICAL): ${char.hairAndFace.trim()}. Eyes: ${char.eyes.trim()}. Build: ${char.bodyBuild.trim()}.`,
    `Locked Outfit: ${char.outfit.trim()}.`,
    `Signature Props: ${char.propsAndWeapons.trim()}.`,
    `Exact Color Palette: ${paletteStr}.`,
    `Mood & Vibe: ${char.personalityVibe.trim()}.`,
    `Style: ${getStylePhrase(char.artStyle)}.`,
    `Do NOT include: ${char.negativeRules.trim()}.`,
  ].join(' ');
}

/**
 * Generates a full Character Bible markdown document suitable for sharing with artists or LoRA training prep.
 */
export function exportCharacterBibleMarkdown(char: CharacterIdentitySheet): string {
  const report = scoreCharacterConsistency(char);
  return [
    `# Character Bible: ${char.name}`,
    `- **Role**: ${char.role}`,
    `- **Archetype**: ${char.archetype}`,
    `- **Identity Seed**: \`${char.seed}\``,
    `- **Consistency Score**: ${report.score}/100 (${report.label})`,
    `- **Color Palette**: ${char.colorPalette.map((c) => `\`${c}\``).join(' · ')}`,
    '',
    '## Locked Visual Traits',
    `- **Hair & Face**: ${char.hairAndFace}`,
    `- **Eyes**: ${char.eyes}`,
    `- **Body Build**: ${char.bodyBuild}`,
    `- **Outfit**: ${char.outfit}`,
    `- **Props & Weapons**: ${char.propsAndWeapons}`,
    `- **Mood / Personality**: ${char.personalityVibe}`,
    '',
    '## Negative Drift Rules',
    char.negativeRules,
    '',
    '## Turnaround Reference Prompt',
    '```',
    compileCharacterShotPrompt(char, 'Full-body character turnaround sheet: front view, side profile, and back view on clean neutral light-grey background, consistent lighting and proportions', {
      aspectRatio: '16:9',
      shotFraming: 'full-body orthopedic turnaround',
    }),
    '```',
  ].join('\n');
}

/**
 * Stamps a locked character's identity prompt and deterministic seed onto a timeline clip.
 */
export function applyCharacterToClip(
  clip: VideoClip,
  char: CharacterIdentitySheet,
  aspectRatio: AspectRatio
): VideoClip {
  return {
    ...clip,
    prompt: compileCharacterShotPrompt(char, clip.prompt || clip.name, { aspectRatio }),
    seed: char.seed + (clip.seed % 97), // deterministic per-clip variation tied to character seed
  };
}

/**
 * Creates an outfit/age variant of a character while preserving core identity seed & face traits.
 */
export function duplicateCharacterSheet(
  source: CharacterIdentitySheet,
  variantLabel: string = 'Variant',
  nowMs: number = Date.now()
): CharacterIdentitySheet {
  return {
    ...source,
    id: `char_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${source.name} (${variantLabel})`,
    colorPalette: [...source.colorPalette],
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

/**
 * Extracts the locked character name from a clip prompt tag if present.
 */
export function detectLockedCharacterName(prompt: string | undefined): string | null {
  if (!prompt) return null;
  const match = prompt.match(/\[CHARACTER LOCK:\s*([^|\]]+?)\s*\|/);
  return match?.[1]?.trim() || null;
}

export interface ProjectConsistencyAudit {
  totalClips: number;
  lockedClips: number;
  unlockedClips: number;
  coveragePercent: number;
  charactersUsed: string[];
}

/**
 * Audits how many timeline video clips carry a locked character identity tag.
 */
export function auditProjectCharacterConsistency(videoClips: VideoClip[]): ProjectConsistencyAudit {
  const totalClips = videoClips.length;
  const names = new Set<string>();
  let lockedClips = 0;
  for (const clip of videoClips) {
    const found = detectLockedCharacterName(clip.prompt);
    if (found) {
      lockedClips++;
      names.add(found);
    }
  }
  return {
    totalClips,
    lockedClips,
    unlockedClips: Math.max(0, totalClips - lockedClips),
    coveragePercent: totalClips === 0 ? 0 : Math.round((lockedClips / totalClips) * 100),
    charactersUsed: Array.from(names),
  };
}

export function loadCharactersLocal(): CharacterIdentitySheet[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_CHARACTERS;
  }
  try {
    const raw = window.localStorage.getItem(CHARACTER_STORAGE_KEY);
    if (!raw) return DEFAULT_CHARACTERS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_CHARACTERS;
    return parsed as CharacterIdentitySheet[];
  } catch {
    return DEFAULT_CHARACTERS;
  }
}

export function saveCharactersLocal(chars: CharacterIdentitySheet[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(chars));
    return true;
  } catch {
    return false;
  }
}
