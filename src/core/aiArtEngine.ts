import type { AspectRatio } from '../types/video';

export type AIArtEngineId = 'pollinations' | 'aihorde';

export type AIArtStyleId =
  | 'sakuga_anime'
  | 'krishna_anime'
  | 'painterly_fantasy'
  | 'cyberpunk_anime'
  | 'manga_ink'
  | 'cinematic_film';

export interface AIArtStylePreset {
  id: AIArtStyleId;
  label: string;
  description: string;
  suffix: string;
  recommendedHordeModel: string;
  atmosphereHint: 'rain' | 'embers' | 'fireflies' | 'sakura' | 'divine_rays' | 'dust_motes';
}

export interface AIArtModelInfo {
  name: string;
  count: number;
  eta: number;
  queued: number;
  recommended: boolean;
}

export interface AIArtModelsResponse {
  checkedAt: number;
  engines: Array<{
    id: AIArtEngineId;
    name: string;
    description: string;
    available: boolean;
    rateNote: string;
  }>;
  hordeModels: AIArtModelInfo[];
}

export interface AIArtGenerateResult {
  ok: boolean;
  engine: AIArtEngineId;
  status: 'done' | 'queued';
  dataUrl?: string;
  mimeType?: string;
  width: number;
  height: number;
  seed: number;
  model: string;
  durationMs?: number;
  jobId?: string;
  queuePosition?: number;
  waitTimeSec?: number;
  workerName?: string;
  error?: string;
}

export const DEFAULT_HORDE_ANIME_MODELS = [
  'Flat-2D Animerge',
  'Anything v5',
  'MeinaMix',
  'Anima-Turbo-v1.1',
  'Rev Animated',
  '526Mix-Animated',
  'Dreamshaper',
];

const UNSAFE_MODEL_PATTERN =
  /\b(nsfw|hentai|explicit|nude|xxx|porn|erotic|afterdark|lewd|furry|yiff|sex|fetish|ecchi)\b/i;

const ANIME_PRIORITY_PATTERN =
  /anime|animerge|anima-turbo|anything|meina|rev animated|526mix|dreamshaper|counterfeit|pastel|ghibli|comic|manga|cel|illust/i;

export const AI_ART_STYLE_PRESETS: AIArtStylePreset[] = [
  {
    id: 'sakuga_anime',
    label: 'Sakuga Action Anime',
    description: 'High-contrast theatrical sword-art lighting & elemental VFX',
    suffix:
      'high-budget theatrical 2D dark fantasy anime keyframe, dynamic action composition, crisp black ink linework, dramatic cel-shading, glowing elemental energy arcs, volumetric moonlight rim lighting, painterly night sky, masterpiece illustration, no text, no watermark',
    recommendedHordeModel: 'Flat-2D Animerge',
    atmosphereHint: 'embers',
  },
  {
    id: 'krishna_anime',
    label: 'Divine Mythic Anime',
    description: 'Radiant golden-cyan rim lighting & serene celestial atmosphere',
    suffix:
      'modern theatrical Indian mythic 2D anime movie still, radiant golden and cerulean rim lighting, ornate traditional silk and jewel details, luminous peacock feather glow, atmospheric lotus mist and fireflies, rich cel-shaded painterly background, masterpiece, no text, no watermark',
    recommendedHordeModel: 'MeinaMix',
    atmosphereHint: 'fireflies',
  },
  {
    id: 'painterly_fantasy',
    label: 'Painterly Fantasy',
    description: 'Lush hand-painted clouds, shrines & warm twilight skies',
    suffix:
      'hand-painted theatrical anime landscape illustration, towering cumulus clouds at twilight, lush atmospheric depth, soft warm sunbeams, crisp cel-shaded characters and architecture, studio film background art, no text, no watermark',
    recommendedHordeModel: 'Rev Animated',
    atmosphereHint: 'sakura',
  },
  {
    id: 'cyberpunk_anime',
    label: 'Cyberpunk Neon',
    description: 'Rain-soaked futuristic streets with cyan-magenta reflections',
    suffix:
      'theatrical cyberpunk 2D anime film still, rain-slicked neon metropolis, volumetric cyan and amber reflections, dramatic high-contrast ink shadows, futuristic atmosphere, crisp cel-shading, no text, no watermark',
    recommendedHordeModel: 'Anything v5',
    atmosphereHint: 'rain',
  },
  {
    id: 'manga_ink',
    label: 'Manga Ink Panel',
    description: 'Expressive black-and-white brush lines with screentone depth',
    suffix:
      'dramatic high-contrast Japanese manga key art, bold black sumi ink brushstrokes, dynamic speedlines, fine screentone shading, stark chiaroscuro lighting, crisp expressive illustration, no text, no speech bubbles, no watermark',
    recommendedHordeModel: 'Flat-2D Animerge',
    atmosphereHint: 'dust_motes',
  },
  {
    id: 'cinematic_film',
    label: 'Cinematic Film Still',
    description: 'Anamorphic lighting, rich color grade & film depth',
    suffix:
      'cinematic 35mm film still, anamorphic depth of field, rich atmospheric volumetric lighting, dramatic composition, subtle organic film grain, ultra detailed, no text, no watermark',
    recommendedHordeModel: 'Dreamshaper',
    atmosphereHint: 'dust_motes',
  },
];

export function getAIArtStylePreset(id: AIArtStyleId): AIArtStylePreset {
  return AI_ART_STYLE_PRESETS.find((s) => s.id === id) || AI_ART_STYLE_PRESETS[0];
}

export function sanitizeArtSeed(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    return Math.floor(Math.random() * 2_000_000_000) + 1;
  }
  return Math.max(1, Math.min(2_147_483_647, Math.floor(n)));
}

export function buildAIArtPrompt(
  rawPrompt: string,
  styleId: AIArtStyleId = 'sakuga_anime',
  characterAnchor?: string
): string {
  const base = rawPrompt.trim();
  const preset = getAIArtStylePreset(styleId);
  const parts: string[] = [];
  if (base) parts.push(base);
  if (characterAnchor && characterAnchor.trim()) {
    parts.push(`character consistency: ${characterAnchor.trim()}`);
  }
  parts.push(preset.suffix);
  return parts.join(', ').slice(0, 1200);
}

/**
 * Computes safe image dimensions respecting each free engine's limits.
 * - Pollinations free tier caps area around 768x768 (multiples of 16).
 * - AI Horde anonymous requests complete fastest at SD multiples of 64 within ~512-768px.
 */
export function computeAspectDimensions(
  aspectRatio: AspectRatio | string,
  engine: AIArtEngineId
): { width: number; height: number } {
  const roundTo = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);
  if (engine === 'pollinations') {
    switch (aspectRatio) {
      case '9:16':
        return { width: 432, height: 768 };
      case '1:1':
        return { width: 704, height: 704 };
      case '4:5':
        return { width: 576, height: 720 };
      case '21:9':
        return { width: 768, height: 336 };
      case '16:9':
      default:
        return { width: 768, height: 432 };
    }
  }
  // AI Horde SD multiples of 64 — stays fast & within free anonymous Kudos budget
  switch (aspectRatio) {
    case '9:16':
      return { width: roundTo(384, 64), height: roundTo(640, 64) };
    case '1:1':
      return { width: 512, height: 512 };
    case '4:5':
      return { width: 512, height: 640 };
    case '21:9':
      return { width: 768, height: 320 };
    case '16:9':
    default:
      return { width: 768, height: 448 };
  }
}

export function buildPollinationsImageUrl(
  prompt: string,
  options: { width: number; height: number; seed: number }
): string {
  const encoded = encodeURIComponent(prompt.trim().slice(0, 1000));
  const w = Math.max(256, Math.min(1024, Math.round(options.width)));
  const h = Math.max(256, Math.min(1024, Math.round(options.height)));
  const seed = sanitizeArtSeed(options.seed);
  return `https://image.pollinations.ai/prompt/${encoded}?width=${w}&height=${h}&seed=${seed}&nologo=true`;
}

export function filterSafeHordeModels(
  rawModels: Array<{ name?: string; count?: number; eta?: number; queued?: number; type?: string }>
): AIArtModelInfo[] {
  const cleaned: AIArtModelInfo[] = [];
  for (const item of rawModels) {
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    if (item.type && item.type !== 'image') continue;
    if (UNSAFE_MODEL_PATTERN.test(name)) continue;
    const count = Number(item.count) || 0;
    if (count <= 0) continue;
    if (!ANIME_PRIORITY_PATTERN.test(name)) continue;
    cleaned.push({
      name,
      count,
      eta: Math.max(0, Math.round(Number(item.eta) || 0)),
      queued: Math.max(0, Number(item.queued) || 0),
      recommended: DEFAULT_HORDE_ANIME_MODELS.includes(name),
    });
  }

  return cleaned
    .sort((a, b) => {
      if (a.recommended !== b.recommended) return a.recommended ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.eta - b.eta;
    })
    .slice(0, 14);
}

export function validateSafeImageHost(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block localhost, IP literals, and internal hostnames
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return (
      host.endsWith('.r2.cloudflarestorage.com') ||
      host === 'stablehorde.net' ||
      host.endsWith('.stablehorde.net') ||
      host === 'aihorde.net' ||
      host.endsWith('.aihorde.net') ||
      host.endsWith('.pollinations.ai') ||
      host === 'pollinations.ai'
    );
  } catch {
    return false;
  }
}

export function isValidHordeJobId(id: string): boolean {
  return /^[a-zA-Z0-9-]{8,64}$/.test(id);
}

export function validateArtGenerateRequest(body: unknown): {
  ok: true;
  engine: AIArtEngineId;
  prompt: string;
  styleId: AIArtStyleId;
  aspectRatio: AspectRatio;
  seed: number;
  model?: string;
  characterAnchor?: string;
} | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid request payload.' };
  }
  const b = body as Record<string, unknown>;
  const rawPrompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
  if (!rawPrompt || rawPrompt.length < 3) {
    return { ok: false, error: 'Enter a scene description of at least 3 characters.' };
  }
  if (rawPrompt.length > 1200) {
    return { ok: false, error: 'Prompt is too long (maximum 1,200 characters).' };
  }

  const engine: AIArtEngineId = b.engine === 'aihorde' ? 'aihorde' : 'pollinations';
  const validStyles = AI_ART_STYLE_PRESETS.map((s) => s.id);
  const styleId: AIArtStyleId = validStyles.includes(b.styleId as AIArtStyleId)
    ? (b.styleId as AIArtStyleId)
    : 'sakuga_anime';

  const validRatios: AspectRatio[] = ['16:9', '9:16', '1:1', '4:5', '21:9'];
  const aspectRatio: AspectRatio = validRatios.includes(b.aspectRatio as AspectRatio)
    ? (b.aspectRatio as AspectRatio)
    : '16:9';

  const seed = sanitizeArtSeed(b.seed);
  const rawModel = typeof b.model === 'string' ? b.model.trim() : '';
  const safeModel =
    rawModel && rawModel.length <= 80 && !UNSAFE_MODEL_PATTERN.test(rawModel)
      ? rawModel
      : undefined;

  const characterAnchor =
    typeof b.characterAnchor === 'string' ? b.characterAnchor.trim().slice(0, 400) : undefined;

  return {
    ok: true,
    engine,
    prompt: rawPrompt,
    styleId,
    aspectRatio,
    seed,
    model: safeModel,
    characterAnchor,
  };
}
