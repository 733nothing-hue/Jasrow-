import {
  AspectRatio,
  ImageAtmosphereType,
  KenBurnsSettings,
  VideoClip,
  VideoStyle,
} from '../types/video';
import { isShreeKrishnaPrompt } from '../engine/promptDirector';

export type CameraMotionPresetId =
  | 'slow_push'
  | 'hero_pullback'
  | 'pan_right'
  | 'pan_left'
  | 'dramatic_drift'
  | 'subtle_breathe';

export interface CameraMotionPreset {
  id: CameraMotionPresetId;
  label: string;
  description: string;
  kenBurns: KenBurnsSettings;
}

export const CAMERA_MOTION_PRESETS: CameraMotionPreset[] = [
  {
    id: 'slow_push',
    label: 'Slow Push-In',
    description: 'Smooth cinema zoom toward focal subject',
    kenBurns: {
      enabled: true,
      startScale: 1.0,
      endScale: 1.18,
      startPanX: 0,
      endPanX: 0,
      startPanY: 0,
      endPanY: -0.04,
    },
  },
  {
    id: 'hero_pullback',
    label: 'Hero Pull-Back',
    description: 'Reveals wide scenery from tight frame',
    kenBurns: {
      enabled: true,
      startScale: 1.22,
      endScale: 1.0,
      startPanX: 0,
      endPanX: 0,
      startPanY: -0.06,
      endPanY: 0,
    },
  },
  {
    id: 'pan_right',
    label: 'Pan Left to Right',
    description: 'Sweeping horizontal establishing move',
    kenBurns: {
      enabled: true,
      startScale: 1.14,
      endScale: 1.14,
      startPanX: -0.25,
      endPanX: 0.25,
      startPanY: 0,
      endPanY: 0,
    },
  },
  {
    id: 'pan_left',
    label: 'Pan Right to Left',
    description: 'Reverse tracking shot across frame',
    kenBurns: {
      enabled: true,
      startScale: 1.14,
      endScale: 1.14,
      startPanX: 0.25,
      endPanX: -0.25,
      startPanY: 0,
      endPanY: 0,
    },
  },
  {
    id: 'dramatic_drift',
    label: 'Dramatic Diagonal',
    description: 'Dynamic anime trailer zoom + pan combo',
    kenBurns: {
      enabled: true,
      startScale: 1.05,
      endScale: 1.26,
      startPanX: -0.18,
      endPanX: 0.14,
      startPanY: 0.08,
      endPanY: -0.08,
    },
  },
  {
    id: 'subtle_breathe',
    label: 'Subtle Breathe',
    description: 'Gentle ambient zoom for title holds',
    kenBurns: {
      enabled: true,
      startScale: 1.0,
      endScale: 1.07,
      startPanX: 0,
      endPanX: 0,
      startPanY: 0,
      endPanY: 0,
    },
  },
];

export const IMAGE_ATMOSPHERE_OPTIONS: Array<{
  value: ImageAtmosphereType;
  label: string;
  desc: string;
}> = [
  { value: 'none', label: 'Pure Image', desc: 'Original artwork with camera motion only' },
  { value: 'fireflies', label: 'Golden Fireflies', desc: 'Warm glowing drifting orbs (Vrindavan / forest)' },
  { value: 'embers', label: 'Battle Embers', desc: 'Rising sparks and glowing ash (action / fire)' },
  { value: 'rain', label: 'Storm Rain', desc: 'Diagonal cinematic rainfall streaks' },
  { value: 'sakura', label: 'Sakura Petals', desc: 'Floating pink cherry blossom petals' },
  { value: 'divine_rays', label: 'Divine Light Rays', desc: 'Slow rotating golden celestial god-rays' },
  { value: 'dust_motes', label: 'Cinema Dust Motes', desc: 'Subtle atmospheric bokeh specks' },
];

export const FREE_IMAGE_PLATFORMS = [
  {
    id: 'gemini',
    name: 'Gemini',
    url: 'https://gemini.google.com/app',
    tip: 'Great for anime key art & consistent multi-shot prompts',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    tip: 'Strong lighting detail, framing & stylized illustrations',
  },
  {
    id: 'copilot',
    name: 'Designer',
    url: 'https://designer.microsoft.com/image-creator',
    tip: 'Fast free DALL-E style concept frames',
  },
] as const;

export function getCameraMotionPreset(id: CameraMotionPresetId): CameraMotionPreset {
  return CAMERA_MOTION_PRESETS.find((p) => p.id === id) || CAMERA_MOTION_PRESETS[0];
}

export function inferAtmosphereForClip(clip: Pick<VideoClip, 'generatorType' | 'prompt' | 'name' | 'style'>): ImageAtmosphereType {
  const combined = `${clip.name} ${clip.prompt}`.toLowerCase();
  if (clip.generatorType === 'anime_krishna_vrindavan' || combined.includes('vrindavan') || combined.includes('yamuna') || combined.includes('firefl')) {
    return 'fireflies';
  }
  if (clip.generatorType === 'anime_krishna_chakra' || combined.includes('chakra') || combined.includes('fire') || combined.includes('ember') || combined.includes('battle')) {
    return 'embers';
  }
  if (clip.generatorType === 'anime_krishna_vishwaroopa' || combined.includes('vishwaroopa') || combined.includes('divine') || combined.includes('cosmic')) {
    return 'divine_rays';
  }
  if (clip.generatorType === 'cyber_city' || combined.includes('rain') || combined.includes('storm') || combined.includes('lightning')) {
    return 'rain';
  }
  if (clip.generatorType === 'anime_action' || combined.includes('sakura') || combined.includes('blossom') || combined.includes('petal')) {
    return 'sakura';
  }
  if (clip.style === 'cinematic_photoreal' || clip.style === 'vintage_film') {
    return 'dust_motes';
  }
  return 'fireflies';
}

export function inferDefaultCharacterAnchor(clips: VideoClip[]): string {
  const joined = clips.map((c) => `${c.name} ${c.prompt}`).join(' ');
  if (isShreeKrishnaPrompt(joined)) {
    return 'Young Shree Krishna, serene deep blue skin, ornate golden crown with iridescent peacock feather (mor pankh), flowing golden pitambara silk, glowing cyan-gold rim lighting, modern theatrical anime film art style';
  }
  const firstStyle = clips[0]?.style || 'cinematic_photoreal';
  if (firstStyle === 'cyberpunk_neon') {
    return 'Futuristic neon-lit cyberpunk metropolis, reflective wet asphalt, cyan and magenta volumetric rim light, detailed cinematic concept art';
  }
  if (firstStyle === 'anime_manga') {
    return 'High-budget theatrical 2D anime key visual, expressive cel-shading, dynamic rim lighting, painted sky clouds, crisp linework';
  }
  return 'Consistent cinematic film still, natural depth of field, rich color grading, balanced wide composition';
}

function getStyleDirective(style: VideoStyle): string {
  switch (style) {
    case 'anime_manga':
      return '2D theatrical anime key frame, crisp hand-drawn cel shading, painterly background art, dramatic rim lighting, dynamic composition';
    case 'cyberpunk_neon':
      return 'Cyberpunk sci-fi film still, volumetric neon rain, moody atmospheric haze, ultra-detailed reflections';
    case 'claymation':
      return 'Handcrafted stop-motion claymation diorama, tactile plasticine texture, warm miniature studio lighting, shallow depth of field';
    case 'pixel_art':
      return 'Crisp 16-bit retro pixel art illustration, rich sunset palette, parallax depth, nostalgic arcade aesthetic';
    case 'vintage_film':
      return '1970s 35mm film still, organic film grain, warm analog halation, natural lighting';
    case 'minimal_motion':
      return 'Clean modern editorial graphic illustration, bold geometric shapes, balanced negative space, crisp lighting';
    case 'cinematic_photoreal':
    default:
      return 'Photorealistic 35mm cinema still, anamorphic lens depth, rich atmospheric lighting, ultra sharp detail';
  }
}

export function buildSceneImagePrompt(
  clip: Pick<VideoClip, 'name' | 'prompt' | 'style' | 'generatorType'>,
  options: {
    aspectRatio: AspectRatio;
    characterAnchor?: string;
    sceneNumber?: number;
    totalScenes?: number;
  }
): string {
  const parts: string[] = [];
  if (options.sceneNumber && options.totalScenes) {
    parts.push(`Shot ${options.sceneNumber}/${options.totalScenes} — ${clip.name}.`);
  } else if (clip.name) {
    parts.push(`${clip.name}.`);
  }

  parts.push(clip.prompt.trim());

  if (options.characterAnchor && options.characterAnchor.trim()) {
    parts.push(`Consistency anchor: ${options.characterAnchor.trim()}.`);
  }

  parts.push(`Style: ${getStyleDirective(clip.style)}.`);
  parts.push(`Aspect ratio: ${options.aspectRatio} widescreen frame.`);
  parts.push('No text, no captions, no subtitles, no watermark, no logos, no UI overlays.');

  return parts.join(' ');
}

export function buildBatchImagePromptSheet(
  clips: VideoClip[],
  options: { aspectRatio: AspectRatio; characterAnchor?: string; projectName?: string }
): string {
  const header = options.projectName
    ? `=== JARSOW Free Image Keyframe Sheet: ${options.projectName} (${clips.length} shots, ${options.aspectRatio}) ===`
    : `=== JARSOW Free Image Keyframe Sheet (${clips.length} shots, ${options.aspectRatio}) ===`;

  const lines = clips.map((clip, idx) => {
    const start = clip.startTime.toFixed(1);
    const end = (clip.startTime + clip.duration).toFixed(1);
    const prompt = buildSceneImagePrompt(clip, {
      aspectRatio: options.aspectRatio,
      characterAnchor: options.characterAnchor,
      sceneNumber: idx + 1,
      totalScenes: clips.length,
    });
    return `[Shot ${idx + 1} | ${start}s-${end}s]\n${prompt}`;
  });

  return [header, ...lines].join('\n\n');
}

export function computeSafeImageDimensions(
  srcWidth: number,
  srcHeight: number,
  maxEdge: number = 1280
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcWidth));
  const safeH = Math.max(1, Math.round(srcHeight));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxEdge) {
    return { width: safeW, height: safeH };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64Len = dataUrl.length - (commaIdx + 1);
  return Math.floor((b64Len * 3) / 4);
}

/**
 * Compresses an uploaded or pasted image File/Blob client-side to a crisp data URL
 * so it persists reliably in JARSOW's 30s localStorage auto-save across reloads.
 */
export async function compressImageFileToDataUrl(
  file: Blob,
  maxEdge: number = 1024,
  quality: number = 0.8
): Promise<{ dataUrl: string; width: number; height: number; byteSize: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const target = computeSafeImageDimensions(img.naturalWidth, img.naturalHeight, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable for image compression.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, target.width, target.height);

    // Prefer WebP for crisp quality at small storage footprint; fall back to JPEG
    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    return {
      dataUrl,
      width: target.width,
      height: target.height,
      byteSize: estimateDataUrlBytes(dataUrl),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
