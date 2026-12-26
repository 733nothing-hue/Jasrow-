/**
 * JARSOW Sakuga Artist System
 *
 * Original high-contrast elemental action anime stylization engine inspired by
 * cinematic Japanese cel-shaded sword-art compositing (ukiyo-e waves, flame arcs,
 * lightning smears, wisteria moonlight, crisp ink outlines, and impact frames).
 *
 * Note: This engine executes deterministic procedural 2D Canvas art & VFX locally
 * (no neural diffusion weights inside the browser). It also generates consistent
 * shot prompts so users can upgrade keyframes via free external image generators.
 */

import {
  AspectRatio,
  AudioClip,
  ColorGradePreset,
  EffectOverlayClip,
  GeneratorType,
  Project,
  RESOLUTION_PRESETS,
  TextOverlayClip,
  TransitionType,
  VideoClip,
} from '../types/video';

export type SakugaStyleId =
  | 'water_slash'
  | 'flame_arc'
  | 'thunder_flash'
  | 'mist_veil';

export interface SakugaStylePreset {
  id: SakugaStyleId;
  name: string;
  japaneseMotif: string;
  generatorType: GeneratorType;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    ink: string;
  };
  colorGrade: ColorGradePreset;
  atmosphere: 'rain' | 'embers' | 'dust_motes' | 'sakura';
  description: string;
  promptAnchor: string;
  recommendedFps: 12 | 24;
  impactFrameCadenceSec: number;
}

export const SAKUGA_STYLE_PRESETS: Record<SakugaStyleId, SakugaStylePreset> = {
  water_slash: {
    id: 'water_slash',
    name: 'Tidal Wave Slash',
    japaneseMotif: 'Ukiyo-e Water Arc',
    generatorType: 'sakuga_water_slash',
    palette: {
      primary: '#0ea5e9',
      secondary: '#1e3a8a',
      accent: '#e0f2fe',
      ink: '#040914',
    },
    colorGrade: 'teal_orange',
    atmosphere: 'rain',
    description: 'Layered woodblock-inspired indigo-cyan waves, crisp foam curls, katana arc smear, and moonlit rain.',
    promptAnchor:
      'High-budget theatrical dark fantasy 2D anime key frame, dynamic swordsman unleashing flowing ukiyo-e indigo and cyan water wave slash with crisp white foam crests and bold black ink outlines, wet night bamboo forest background, dramatic moonlight rim light, cinematic motion blur, no text or watermarks',
    recommendedFps: 24,
    impactFrameCadenceSec: 2.2,
  },
  flame_arc: {
    id: 'flame_arc',
    name: 'Blazing Sun Arc',
    japaneseMotif: 'Solar Fire Ribbon',
    generatorType: 'sakuga_flame_arc',
    palette: {
      primary: '#f97316',
      secondary: '#dc2626',
      accent: '#fef08a',
      ink: '#1a0505',
    },
    colorGrade: 'sunset_gold',
    atmosphere: 'embers',
    description: 'Swirling crimson-amber flame ribbons with white-hot core smears, heat aura, rising embers, and impact flash.',
    promptAnchor:
      'High-budget theatrical dark fantasy 2D anime key frame, sweeping golden-crimson flame arc radiating incandescent sparks across a moonlit battlefield, bold cel-shaded ink contours, dramatic orange rim lighting, painterly ash sky, ultra-dynamic low-angle action shot, no text or watermarks',
    recommendedFps: 24,
    impactFrameCadenceSec: 1.8,
  },
  thunder_flash: {
    id: 'thunder_flash',
    name: 'Thunder Flash Strike',
    japaneseMotif: 'Lightning Dash Smear',
    generatorType: 'sakuga_thunder_flash',
    palette: {
      primary: '#facc15',
      secondary: '#0284c7',
      accent: '#ffffff',
      ink: '#050814',
    },
    colorGrade: 'bleach_bypass',
    atmosphere: 'rain',
    description: 'High-voltage golden lightning forks, horizontal dash speed-smears, storm silhouettes, and monochrome flash frames.',
    promptAnchor:
      'High-budget theatrical dark fantasy 2D anime key frame, lightning-fast horizontal sword dash leaving jagged golden-yellow and electric-blue thunder arcs tearing through a midnight storm, dramatic stark silhouette contrast, split-second anime impact lighting, no text or watermarks',
    recommendedFps: 24,
    impactFrameCadenceSec: 1.4,
  },
  mist_veil: {
    id: 'mist_veil',
    name: 'Wisteria Moon Veil',
    japaneseMotif: 'Moonlit Shrine Mist',
    generatorType: 'sakuga_mist_veil',
    palette: {
      primary: '#a78bfa',
      secondary: '#312e81',
      accent: '#f5d0fe',
      ink: '#09061a',
    },
    colorGrade: 'kodachrome',
    atmosphere: 'sakura',
    description: 'Volumetric indigo-silver mist layers, glowing hanging wisteria blossoms, shrine torii silhouette, and moonlight halo.',
    promptAnchor:
      'High-budget theatrical dark fantasy 2D anime key frame, serene moonlit mountain shrine surrounded by glowing violet wisteria blossoms and drifting silver volumetric mist, crisp cel-shaded rim lighting, painterly atmospheric depth, poetic calm before battle, no text or watermarks',
    recommendedFps: 12,
    impactFrameCadenceSec: 4.5,
  },
};

export const SAKUGA_PRESET_LIST: SakugaStylePreset[] = Object.values(SAKUGA_STYLE_PRESETS);

export interface SakugaShotBlueprint {
  title: string;
  styleId: SakugaStyleId;
  durationWeight: number;
  overlayText?: string;
  transitionOut: TransitionType;
  speed: number;
  prompt: string;
}

export const SAKUGA_TRAILER_BLUEPRINT: SakugaShotBlueprint[] = [
  {
    title: 'Act I: Wisteria Moon Prologue',
    styleId: 'mist_veil',
    durationWeight: 6.5,
    overlayText: 'BENEATH THE WISTERIA MOON',
    transitionOut: 'dissolve',
    speed: 0.9,
    prompt: 'Moonlit shrine silhouette shrouded in glowing violet wisteria petals and drifting silver mist',
  },
  {
    title: 'Act II: Gathering Mist & Steel',
    styleId: 'mist_veil',
    durationWeight: 5.5,
    overlayText: 'SHADOWS STIR IN THE NIGHT',
    transitionOut: 'whip_pan',
    speed: 1.05,
    prompt: 'Wide establishing shot over misty bamboo hills as cold moonlight cuts through fog',
  },
  {
    title: 'Act III: First Form · Tidal Slash',
    styleId: 'water_slash',
    durationWeight: 5.5,
    overlayText: 'FIRST FORM · TIDAL ARC',
    transitionOut: 'zoom_blur',
    speed: 1.25,
    prompt: 'Sweeping ukiyo-e indigo-cyan water wave slash curling around moonlit rain streaks',
  },
  {
    title: 'Act IV: Rapid Current Exchange',
    styleId: 'water_slash',
    durationWeight: 4.0,
    overlayText: 'FLOW LIKE STILL WATER',
    transitionOut: 'whip_pan',
    speed: 1.55,
    prompt: 'High-speed water dragon ribbon spiraling across dark ink silhouette horizon',
  },
  {
    title: 'Act V: Thunder Flash · Breakpoint',
    styleId: 'thunder_flash',
    durationWeight: 3.5,
    overlayText: 'STRIKE FASTER THAN THUNDER',
    transitionOut: 'glitch',
    speed: 1.9,
    prompt: 'Blinding gold lightning dash splitting midnight storm clouds with stark impact flash',
  },
  {
    title: 'Act VI: Storm Climax Surge',
    styleId: 'thunder_flash',
    durationWeight: 3.5,
    overlayText: 'ZERO HESITATION',
    transitionOut: 'zoom_blur',
    speed: 1.85,
    prompt: 'Twin electric-blue and gold lightning forks shattering radial anime speedlines',
  },
  {
    title: 'Act VII: Blazing Sun Awakening',
    styleId: 'flame_arc',
    durationWeight: 5.5,
    overlayText: 'IGNITE THE BLAZING SUN',
    transitionOut: 'light_leak',
    speed: 1.45,
    prompt: 'Explosive crimson-gold flame dragon arc erupting with white-hot core smear and rising embers',
  },
  {
    title: 'Act VIII: Final Solar Cleave',
    styleId: 'flame_arc',
    durationWeight: 5.0,
    overlayText: 'UNBREAKABLE RESOLVE',
    transitionOut: 'zoom_blur',
    speed: 1.7,
    prompt: 'Inferno circular sword slash illuminating storm sky with high-contrast monochrome impact frame',
  },
  {
    title: 'Act IX: Tempest Clash (Water × Fire)',
    styleId: 'water_slash',
    durationWeight: 4.5,
    overlayText: 'TIDE MEETS FLAME',
    transitionOut: 'light_leak',
    speed: 1.4,
    prompt: 'Turbulent cerulean wave arcs colliding with glowing amber embers beneath full moon',
  },
  {
    title: 'Act X: Dawn Above the Shrine',
    styleId: 'mist_veil',
    durationWeight: 5.5,
    overlayText: 'DAWN BREAKS AT LAST',
    transitionOut: 'dissolve',
    speed: 0.9,
    prompt: 'Peaceful silver mist drifting across wisteria forest as storm settles into calm night',
  },
  {
    title: 'Finale: Sakuga Title Card',
    styleId: 'flame_arc',
    durationWeight: 5.5,
    overlayText: 'BLADE OF DAWN · JARSOW SAKUGA',
    transitionOut: 'none',
    speed: 0.85,
    prompt: 'Heroic glowing ember finale frame with golden solar halo and calm rising ash',
  },
];

export function isSakugaGenerator(gen: GeneratorType): boolean {
  return (
    gen === 'sakuga_water_slash' ||
    gen === 'sakuga_flame_arc' ||
    gen === 'sakuga_thunder_flash' ||
    gen === 'sakuga_mist_veil'
  );
}

export function buildSakugaPrompt(
  styleId: SakugaStyleId,
  customAction: string,
  aspectRatio: AspectRatio = '16:9'
): string {
  const preset = SAKUGA_STYLE_PRESETS[styleId];
  const action = customAction.trim() || preset.description;
  return `${action}. ${preset.promptAnchor}. Aspect ratio: ${aspectRatio} theatrical widescreen.`;
}

/**
 * Generates a complete, synced 60s (or custom duration) Demon Slayer-style elemental Sakuga anime project.
 */
export function buildSakugaTrailerProject(options: {
  duration?: number;
  aspectRatio?: AspectRatio;
  fps?: 24 | 30;
  projectTitle?: string;
} = {}): Project {
  const duration = Math.max(10, Math.min(1800, options.duration ?? 60));
  const aspectRatio = options.aspectRatio ?? '16:9';
  const fps = options.fps ?? 24;
  const resolution = RESOLUTION_PRESETS[aspectRatio][0];
  const baseStamp = Date.now();

  const totalWeight = SAKUGA_TRAILER_BLUEPRINT.reduce((s, b) => s + b.durationWeight, 0);
  let cursor = 0;

  const videoClips: VideoClip[] = [];
  const textClips: TextOverlayClip[] = [];

  SAKUGA_TRAILER_BLUEPRINT.forEach((beat, idx) => {
    const preset = SAKUGA_STYLE_PRESETS[beat.styleId];
    const isLast = idx === SAKUGA_TRAILER_BLUEPRINT.length - 1;
    const rawDur = (beat.durationWeight / totalWeight) * duration;
    const clipDuration = isLast
      ? Number(Math.max(1, duration - cursor).toFixed(3))
      : Number(rawDur.toFixed(3));

    const clip: VideoClip = {
      id: `sakuga_clip_${baseStamp}_${idx}`,
      name: beat.title,
      startTime: Number(cursor.toFixed(3)),
      duration: clipDuration,
      layer: 'video',
      prompt: buildSakugaPrompt(beat.styleId, beat.prompt, aspectRatio),
      generatorType: preset.generatorType,
      style: 'anime_manga',
      speed: beat.speed,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [
        { time: 0, transform: { x: 0, y: 0, scale: 1.0, rotation: 0, opacity: 1 } },
        { time: clipDuration, transform: { x: 0, y: 0, scale: 1.09, rotation: 0, opacity: 1 } },
      ],
      transitionIn: { type: idx === 0 ? 'none' : 'dissolve', duration: 0.4 },
      transitionOut: {
        type: isLast ? 'none' : beat.transitionOut,
        duration: isLast ? 0 : Math.min(0.55, clipDuration * 0.22),
      },
      colorGrade: preset.colorGrade,
      filterSettings: {
        brightness: 1.02,
        contrast: 1.18,
        saturation: 1.28,
        blur: 0,
        hueRotate: 0,
        sepia: 0,
        invert: 0,
        vignette: 0.34,
        filmGrain: 0.1,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.12, smoothness: 0.05 },
      kenBurns: {
        enabled: true,
        startScale: 1.0,
        endScale: 1.14,
        startPanX: idx % 2 === 0 ? -0.14 : 0.14,
        endPanX: idx % 2 === 0 ? 0.14 : -0.14,
        startPanY: 0.02,
        endPanY: -0.02,
      },
      imageAtmosphere: preset.atmosphere,
      imageAtmosphereIntensity: 0.55,
      seed: 7000 + idx * 313,
    };

    videoClips.push(clip);

    if (beat.overlayText) {
      textClips.push({
        id: `sakuga_text_${baseStamp}_${idx}`,
        text: beat.overlayText,
        startTime: Number((cursor + 0.2).toFixed(3)),
        duration: Math.max(1.4, Number((clipDuration - 0.45).toFixed(3))),
        layer: 'text',
        animation: isLast ? 'glow_pulse' : idx % 2 === 0 ? 'fade' : 'slide_up',
        fontSize: Math.round(resolution.width < 1200 ? (isLast ? 38 : 28) : isLast ? 52 : 40),
        fontFamily: 'Plus Jakarta Sans',
        color: preset.palette.accent,
        backgroundColor: isLast ? 'rgba(6, 4, 14, 0.82)' : 'rgba(4, 6, 16, 0.62)',
        outlineColor: 'rgba(0, 0, 0, 0.72)',
        outlineWidth: 2,
        position: { x: 50, y: isLast ? 50 : 84 },
        alignment: 'center',
      });
    }

    cursor += clipDuration;
  });

  const p1 = Number((duration * 0.25).toFixed(2));
  const p2 = Number((duration * 0.6).toFixed(2));

  const audioClips: AudioClip[] = [
    {
      id: `sakuga_audio_${baseStamp}_0`,
      name: 'Wisteria Night Strings (Act I)',
      startTime: 0,
      duration: p1,
      layer: 'audio',
      synthType: 'cinematic_strings',
      volume: 0.8,
      fadeIn: 1.2,
      fadeOut: 0.8,
      pitch: 0.95,
      mute: false,
      ducking: false,
    },
    {
      id: `sakuga_audio_${baseStamp}_1`,
      name: 'Elemental Sakuga War Drums (Climax)',
      startTime: p1,
      duration: Number((p2 - p1).toFixed(2)),
      layer: 'audio',
      synthType: 'epic_drums',
      volume: 0.92,
      fadeIn: 0.4,
      fadeOut: 0.6,
      pitch: 1.08,
      mute: false,
      ducking: false,
    },
    {
      id: `sakuga_audio_${baseStamp}_2`,
      name: 'Blazing Finale Strings & Taiko',
      startTime: p2,
      duration: Number((duration - p2).toFixed(2)),
      layer: 'audio',
      synthType: 'epic_drums',
      volume: 0.9,
      fadeIn: 0.4,
      fadeOut: 1.6,
      pitch: 1.15,
      mute: false,
      ducking: false,
    },
  ];

  const effectClips: EffectOverlayClip[] = [
    {
      id: `sakuga_eff_${baseStamp}_0`,
      name: 'Moonlit Storm Rain',
      startTime: Number((duration * 0.22).toFixed(2)),
      duration: Number((duration * 0.32).toFixed(2)),
      layer: 'effect',
      effectType: 'rain_drops',
      intensity: 0.4,
    },
    {
      id: `sakuga_eff_${baseStamp}_1`,
      name: 'Solar Anamorphic Flare',
      startTime: Number((duration * 0.56).toFixed(2)),
      duration: Number((duration * 0.44).toFixed(2)),
      layer: 'effect',
      effectType: 'anamorphic_flare',
      intensity: 0.45,
    },
  ];

  return {
    id: `proj_sakuga_${baseStamp}`,
    name: options.projectTitle || 'Blade of Dawn · Sakuga Anime Trailer',
    aspectRatio,
    resolution,
    fps,
    duration,
    currentTime: 0,
    isPlaying: false,
    loop: false,
    videoClips,
    brollClips: [],
    textClips,
    audioClips,
    effectClips,
    selectedClipId: videoClips[0]?.id || null,
    selectedLayer: 'video',
    timelineZoom: Math.max(12, Math.min(100, Math.round(900 / duration))),
    snapToGrid: true,
    volume: 0.85,
  };
}
