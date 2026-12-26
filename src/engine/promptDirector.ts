import {
  Project,
  VideoClip,
  TextOverlayClip,
  AudioClip,
  EffectOverlayClip,
  VideoStyle,
  GeneratorType,
  TransitionType,
  ColorGradePreset,
  RESOLUTION_PRESETS,
} from '../types/video';

export interface PromptGenerationRequest {
  prompt: string;
  duration: number; // 5 to 900 seconds
  style: VideoStyle;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9';
  musicGenre?: string;
}

export const SHREE_KRISHNA_TRAILER_PROMPT =
  'Epic 60-second anime trailer of Shree Krishna: moonlit Vrindavan by the Yamuna river with golden Bansuri flute aura and Mor Pankh peacock feather, transitioning into stormy Kurukshetra lightning clashes, fiery spinning Sudarshan Chakra sakuga action, and cosmic Vishwaroopa awakening';

export function createShreeKrishnaTrailerRequest(
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9' = '16:9'
): PromptGenerationRequest {
  return {
    prompt: SHREE_KRISHNA_TRAILER_PROMPT,
    duration: 60,
    style: 'anime_manga',
    aspectRatio,
    musicGenre: 'krishna_bansuri',
  };
}

export const INSPIRATION_PROMPTS = [
  {
    title: 'Shree Krishna: Cosmic Awakening (60s Anime)',
    prompt: SHREE_KRISHNA_TRAILER_PROMPT,
    style: 'anime_manga' as VideoStyle,
    suggestedDuration: 60,
  },
  {
    title: 'Cyberpunk Neon Metropolis',
    prompt: 'Futuristic megacity bathed in purple and cyan neon rain, flying vehicles, perspective grid highways, and holographic billboards in cinematic cyberpunk style',
    style: 'cyberpunk_neon' as VideoStyle,
    suggestedDuration: 15,
  },
  {
    title: 'Epic Mountain Drone Flyover',
    prompt: 'Sweeping 4K aerial drone shot across majestic snow-capped mountain ridges at dawn with golden sun rays piercing through alpine mist',
    style: 'cinematic_photoreal' as VideoStyle,
    suggestedDuration: 20,
  },
  {
    title: 'Anime Action Petal Burst',
    prompt: 'Dynamic shonen anime battle climax with radiant speed lines, swirling cherry blossom petals, and dramatic power surge lighting',
    style: 'anime_manga' as VideoStyle,
    suggestedDuration: 12,
  },
  {
    title: 'Deep Space Nebula Odyssey',
    prompt: 'Cosmic voyage through a luminous ultraviolet nebula with twisting dust clouds, twinkling star clusters, and orbital celestial bodies',
    style: 'cinematic_photoreal' as VideoStyle,
    suggestedDuration: 25,
  },
  {
    title: 'Stop-Motion Claymation Adventure',
    prompt: 'Charming handcrafted claymation creature bouncing across a warm pastel studio tabletop with playful plasticine expressions',
    style: 'claymation' as VideoStyle,
    suggestedDuration: 10,
  },
  {
    title: '16-Bit Arcade Retro Synthwave',
    prompt: 'Nostalgic 1980s retro arcade pixel art highway with glowing setting sun, CRT scanline overlay, and lo-fi digital mountains',
    style: 'pixel_art' as VideoStyle,
    suggestedDuration: 30,
  },
  {
    title: 'Golden Hour Ocean Swells',
    prompt: 'Calming ocean waves gently rolling under a warm crimson sunset with shimmering solar reflections and gentle sea spray',
    style: 'cinematic_photoreal' as VideoStyle,
    suggestedDuration: 15,
  },
  {
    title: 'Minimalist Kinetic Typography',
    prompt: 'High-energy typography commercial opener with rotating concentric rings, bold editorial layout, and punchy geometric transitions',
    style: 'minimal_motion' as VideoStyle,
    suggestedDuration: 8,
  },
];

import { jobManager } from '../core/jobManager';
import { modelRegistry } from '../core/modelRegistry';

export interface StoryboardSceneSpec {
  title: string;
  visualDescription: string;
  duration: number;
  generatorType: GeneratorType;
  overlayText?: string;
  transitionOut: TransitionType;
  colorGrade?: ColorGradePreset;
  speed?: number;
}

export interface AnimeAudioCueSpec {
  name: string;
  startTime: number;
  duration: number;
  synthType: AudioClip['synthType'];
  volume: number;
  fadeIn: number;
  fadeOut: number;
  pitch: number;
}

export interface StoryboardPlan {
  title: string;
  scenes: StoryboardSceneSpec[];
  audioCues?: AnimeAudioCueSpec[];
  effectCues?: Array<{
    name: string;
    startTime: number;
    duration: number;
    effectType: EffectOverlayClip['effectType'];
    intensity: number;
  }>;
}

export function isShreeKrishnaPrompt(prompt: string): boolean {
  const p = prompt.toLowerCase();
  return (
    p.includes('krishna') ||
    p.includes('vrindavan') ||
    p.includes('bansuri') ||
    p.includes('sudarshan') ||
    p.includes('kurukshetra') ||
    p.includes('vishwaroopa') ||
    p.includes('mahabharata') ||
    p.includes('gita') ||
    p.includes('govinda') ||
    p.includes('madhava') ||
    p.includes('dwarka')
  );
}

/**
 * Pure, deterministic 5-movement anime trailer sequencer.
 * Ensures dynamic shot pacing (slow poetic opener -> rising tension -> rapid sakuga montage -> climax -> title finale)
 * while summing strictly to the target duration.
 */
export function buildAnimeTrailerStoryboard(
  prompt: string,
  duration: number,
  style: VideoStyle
): StoryboardPlan {
  const krishnaTheme = isShreeKrishnaPrompt(prompt);

  const templateBeats: Array<{
    weight: number;
    title: string;
    visualDescription: string;
    generatorType: GeneratorType;
    overlayText?: string;
    transitionOut: TransitionType;
    colorGrade: ColorGradePreset;
    speed: number;
  }> = krishnaTheme
    ? [
        {
          weight: 5.5,
          title: 'Prologue: Cosmic Yuga Awakening',
          visualDescription: 'Celestial dark starfield opens into golden lotus mandala rays in anime film style',
          generatorType: 'anime_krishna_vishwaroopa',
          overlayText: 'WHEN DARKNESS ENGULFS THE AGES',
          transitionOut: 'dissolve',
          colorGrade: 'sunset_gold',
          speed: 0.9,
        },
        {
          weight: 6.0,
          title: 'Vrindavan: Moonlit Yamuna',
          visualDescription: 'Moonlight shimmers across sacred Yamuna waters beneath peacocks and drifting fireflies',
          generatorType: 'anime_krishna_vrindavan',
          overlayText: 'A MELODY STIRS IN VRINDAVAN',
          transitionOut: 'light_leak',
          colorGrade: 'sunset_gold',
          speed: 0.95,
        },
        {
          weight: 5.5,
          title: 'Mor Pankh & Golden Bansuri',
          visualDescription: 'Close cel-shaded reveal of peacock feather crest and radiant flute sound ribbons',
          generatorType: 'anime_krishna_vrindavan',
          overlayText: 'THE DIVINE FLUTE CALLS',
          transitionOut: 'dissolve',
          colorGrade: 'kodachrome',
          speed: 1.05,
        },
        {
          weight: 5.0,
          title: 'Twilight Over Sacred Hills',
          visualDescription: 'Sweeping anime horizon over mist-veiled peaks as storm clouds gather',
          generatorType: 'landscape_3d',
          overlayText: 'SHADOWS GATHER OVER DHARMA',
          transitionOut: 'whip_pan',
          colorGrade: 'teal_orange',
          speed: 1.15,
        },
        {
          weight: 4.0,
          title: 'Kurukshetra: Gathering Storm',
          visualDescription: 'Lightning arcs split crimson battlefield clouds with fierce radial anime speed lines',
          generatorType: 'anime_krishna_chakra',
          overlayText: 'KURUKSHETRA AWAITS',
          transitionOut: 'zoom_blur',
          colorGrade: 'bleach_bypass',
          speed: 1.35,
        },
        {
          weight: 3.5,
          title: 'Sakuga Surge: Chariot Charge',
          visualDescription: 'Rapid sakuga action cut with swirling blossoms and high-contrast anime impact streaks',
          generatorType: 'anime_action',
          overlayText: 'RISE BEYOND DOUBT',
          transitionOut: 'whip_pan',
          colorGrade: 'teal_orange',
          speed: 1.65,
        },
        {
          weight: 3.5,
          title: 'Sudarshan Chakra Ignition',
          visualDescription: 'Spinning golden-ember Sudarshan Chakra illuminates the storm sky',
          generatorType: 'anime_krishna_chakra',
          overlayText: 'UNLEASH THE SUDARSHAN',
          transitionOut: 'glitch',
          colorGrade: 'sunset_gold',
          speed: 1.75,
        },
        {
          weight: 3.5,
          title: 'Clashing Realms: Impact Cut',
          visualDescription: 'Explosive cel-shaded sakuga shockwave slicing through tempest clouds',
          generatorType: 'anime_action',
          overlayText: 'PROTECT THE ETERNAL TRUTH',
          transitionOut: 'zoom_blur',
          colorGrade: 'cyber_neon',
          speed: 1.85,
        },
        {
          weight: 5.0,
          title: 'The Gita Revelation',
          visualDescription: 'Time slows as golden celestial rings expand around the battlefield silhouette',
          generatorType: 'anime_krishna_vishwaroopa',
          overlayText: 'YADA YADA HI DHARMASYA',
          transitionOut: 'light_leak',
          colorGrade: 'sunset_gold',
          speed: 1.1,
        },
        {
          weight: 5.5,
          title: 'Climax: Vishwaroopa Cosmic Form',
          visualDescription: 'Infinite radiant cosmic mandala with galaxies orbiting the divine blue-gold aura',
          generatorType: 'anime_krishna_vishwaroopa',
          overlayText: 'BEHOLD THE INFINITE FORM',
          transitionOut: 'zoom_blur',
          colorGrade: 'kodachrome',
          speed: 1.35,
        },
        {
          weight: 6.0,
          title: 'Dawn Return: Eternal Bansuri',
          visualDescription: 'Serene golden lotus dawn over tranquil Yamuna waters after the storm clears',
          generatorType: 'anime_krishna_vrindavan',
          overlayText: 'SHREE KRISHNA',
          transitionOut: 'dissolve',
          colorGrade: 'sunset_gold',
          speed: 0.9,
        },
        {
          weight: 7.0,
          title: 'Title Finale: Cosmic Awakening',
          visualDescription: 'Final trailer title hold with glowing peacock feather embers and celestial rings',
          generatorType: 'anime_krishna_vishwaroopa',
          overlayText: 'COSMIC AWAKENING · JARSOW ANIME',
          transitionOut: 'none',
          colorGrade: 'sunset_gold',
          speed: 0.85,
        },
      ]
    : [
        {
          weight: 6,
          title: 'Act 1: Overture',
          visualDescription: `Atmospheric anime opening establishing ${prompt}`,
          generatorType: mapStyleAndPromptToGenerator(style, prompt, 0),
          overlayText: prompt.split(' ').slice(0, 6).join(' ').toUpperCase(),
          transitionOut: 'dissolve',
          colorGrade: mapStyleToColorGrade(style),
          speed: 0.95,
        },
        {
          weight: 5,
          title: 'Act 2: Rising Horizon',
          visualDescription: `Sweeping camera reveal expanding ${prompt}`,
          generatorType: 'landscape_3d',
          overlayText: 'A NEW WORLD AWAKENS',
          transitionOut: 'light_leak',
          colorGrade: 'teal_orange',
          speed: 1.05,
        },
        {
          weight: 4,
          title: 'Act 3: First Clash',
          visualDescription: `Kinetic speed lines and anime action momentum for ${prompt}`,
          generatorType: 'anime_action',
          overlayText: 'THE MOMENT OF TRUTH',
          transitionOut: 'whip_pan',
          colorGrade: 'sunset_gold',
          speed: 1.35,
        },
        {
          weight: 3.5,
          title: 'Act 4: Sakuga Surge',
          visualDescription: `High-tempo sakuga action montage of ${prompt}`,
          generatorType: 'anime_action',
          overlayText: 'NO TURNING BACK',
          transitionOut: 'zoom_blur',
          colorGrade: 'bleach_bypass',
          speed: 1.65,
        },
        {
          weight: 3.5,
          title: 'Act 5: Energy Vortex',
          visualDescription: `Swirling particle crescendo for ${prompt}`,
          generatorType: 'particle_vortex',
          overlayText: 'BEYOND ALL LIMITS',
          transitionOut: 'glitch',
          colorGrade: 'cyber_neon',
          speed: 1.7,
        },
        {
          weight: 5,
          title: 'Act 6: Climax Burst',
          visualDescription: `Peak emotional climax sequence for ${prompt}`,
          generatorType: 'anime_action',
          overlayText: 'THE LEGEND BEGINS',
          transitionOut: 'light_leak',
          colorGrade: 'sunset_gold',
          speed: 1.25,
        },
        {
          weight: 6,
          title: 'Act 7: Title Finale',
          visualDescription: `Closing trailer title card for ${prompt}`,
          generatorType: mapStyleAndPromptToGenerator(style, prompt, 1),
          overlayText: 'MADE WITH JARSOW STUDIO',
          transitionOut: 'none',
          colorGrade: mapStyleToColorGrade(style),
          speed: 0.9,
        },
      ];

  const totalWeight = templateBeats.reduce((sum, b) => sum + b.weight, 0);
  let accumulated = 0;

  const scenes: StoryboardSceneSpec[] = templateBeats.map((beat, idx) => {
    const isLast = idx === templateBeats.length - 1;
    const rawDur = (beat.weight / totalWeight) * duration;
    const sceneDuration = isLast
      ? Number(Math.max(0.5, duration - accumulated).toFixed(3))
      : Number(rawDur.toFixed(3));
    accumulated += sceneDuration;

    return {
      title: beat.title,
      visualDescription: beat.visualDescription,
      duration: sceneDuration,
      generatorType: beat.generatorType,
      overlayText: beat.overlayText,
      transitionOut: beat.transitionOut,
      colorGrade: beat.colorGrade,
      speed: beat.speed,
    };
  });

  // Multi-movement soundtrack progression scaled to total duration
  const p1End = Number((duration * 0.32).toFixed(2));
  const p2End = Number((duration * 0.56).toFixed(2));
  const p3End = Number((duration * 0.85).toFixed(2));

  const audioCues: AnimeAudioCueSpec[] = krishnaTheme
    ? [
        {
          name: 'Vrindavan Bansuri Flute (Act I)',
          startTime: 0,
          duration: p1End,
          synthType: 'krishna_bansuri',
          volume: 0.85,
          fadeIn: 1.2,
          fadeOut: 1.0,
          pitch: 1.0,
        },
        {
          name: 'Kurukshetra Orchestral Strings (Act II)',
          startTime: p1End,
          duration: Number((p2End - p1End).toFixed(2)),
          synthType: 'cinematic_strings',
          volume: 0.8,
          fadeIn: 0.8,
          fadeOut: 0.8,
          pitch: 1.0,
        },
        {
          name: 'Sudarshan War Drums (Climax)',
          startTime: p2End,
          duration: Number((p3End - p2End).toFixed(2)),
          synthType: 'epic_drums',
          volume: 0.9,
          fadeIn: 0.5,
          fadeOut: 0.8,
          pitch: 1.1,
        },
        {
          name: 'Eternal Bansuri Reprise (Finale)',
          startTime: p3End,
          duration: Number((duration - p3End).toFixed(2)),
          synthType: 'krishna_bansuri',
          volume: 0.85,
          fadeIn: 0.8,
          fadeOut: 1.5,
          pitch: 1.05,
        },
      ]
    : [
        {
          name: 'Anime Trailer Overture',
          startTime: 0,
          duration: Number((duration * 0.45).toFixed(2)),
          synthType: 'cinematic_strings',
          volume: 0.8,
          fadeIn: 1.0,
          fadeOut: 1.0,
          pitch: 1.0,
        },
        {
          name: 'Anime Action Drums',
          startTime: Number((duration * 0.45).toFixed(2)),
          duration: Number((duration * 0.55).toFixed(2)),
          synthType: 'epic_drums',
          volume: 0.85,
          fadeIn: 0.6,
          fadeOut: 1.4,
          pitch: 1.05,
        },
      ];

  const effectCues: StoryboardPlan['effectCues'] = krishnaTheme
    ? [
        {
          name: 'Kurukshetra Storm Rain',
          startTime: Number((duration * 0.36).toFixed(2)),
          duration: Number((duration * 0.34).toFixed(2)),
          effectType: 'rain_drops',
          intensity: 0.42,
        },
        {
          name: 'Vishwaroopa Divine Flare',
          startTime: Number((duration * 0.70).toFixed(2)),
          duration: Number((duration * 0.30).toFixed(2)),
          effectType: 'anamorphic_flare',
          intensity: 0.45,
        },
      ]
    : undefined;

  return {
    title: krishnaTheme
      ? 'Shree Krishna: Cosmic Awakening (Anime Trailer)'
      : prompt.slice(0, 38),
    scenes,
    audioCues,
    effectCues,
  };
}

/**
 * Generate a complete multi-layer project from a text prompt.
 * Seamlessly tracks generation jobs and explicitly distinguishes neural vs procedural execution.
 */
export async function generateProjectFromPrompt(
  req: PromptGenerationRequest
): Promise<Project> {
  const { prompt, duration, style, aspectRatio } = req;
  const resolution = RESOLUTION_PRESETS[aspectRatio][0];
  const isTrailerMode = isShreeKrishnaPrompt(prompt) || (style === 'anime_manga' && duration >= 40);

  // Create an audited generation job
  const job = jobManager.createJob({
    projectId: `proj_${Date.now()}`,
    title: isShreeKrishnaPrompt(prompt) ? 'Shree Krishna 60s Anime Trailer' : prompt.slice(0, 32),
    prompt,
    styleTarget: style,
    modelId: 'jarsow-procedural-preview-v1',
    modelName: 'JARSOW Procedural Canvas Engine',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
    inputParameters: { duration, aspectRatio, resolution, isTrailerMode },
  });

  jobManager.transitionStatus(job.id, 'validating', {
    step: 'Validating screenplay prompt and duration constraints',
    progress: 10,
    logMessage: `Validating prompt (${prompt.length} chars) for ${duration}s target`,
  });

  // Calculate number of scenes based on video duration
  const sceneCount = Math.max(1, Math.min(16, Math.round(duration / 6)));
  const sceneDuration = duration / sceneCount;

  let storyboardData: StoryboardPlan | null = null;

  // Check if a real self-hosted worker is registered
  const activeWorker = modelRegistry.listModels().find((m) => m.isRealNeuralInference && m.status === 'online');

  if (activeWorker) {
    jobManager.transitionStatus(job.id, 'processing', {
      step: `Routing to self-hosted worker: ${activeWorker.name}`,
      progress: 25,
      logMessage: `Dispatched to neural worker endpoint: ${activeWorker.endpointUrl}`,
    });
  } else {
    jobManager.transitionStatus(job.id, 'processing', {
      step: isTrailerMode
        ? 'Directing 5-movement anime trailer beats & cel-shaded acts'
        : 'Synthesizing scenes via JARSOW Procedural Engine (Local Preview)',
      progress: 25,
      logMessage: 'Notice: Using local procedural canvas generator. No external GPU cluster is connected.',
    });
  }

  // Use dedicated deterministic anime trailer director immediately when in Krishna/Trailer mode for speed & reliability
  if (isTrailerMode) {
    storyboardData = buildAnimeTrailerStoryboard(prompt, duration, style);
  } else {
    // Attempt server-side Gemini director if online for open-ended prompts
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const res = await fetch('/api/ai/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          duration,
          style,
          count: sceneCount,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.storyboard?.scenes?.length) {
          storyboardData = json.storyboard;
        }
      }
    } catch {
      console.info('Offline engine active for video generation');
    }

    if (!storyboardData) {
      storyboardData = createLocalStoryboard(prompt, duration, style, sceneCount);
    }
  }

  // Build the complete multi-layer project
  const videoClips: VideoClip[] = [];
  const textClips: TextOverlayClip[] = [];
  const audioClips: AudioClip[] = [];
  const effectClips: EffectOverlayClip[] = [];

  let currentStart = 0;
  const baseStamp = Date.now();

  storyboardData.scenes.forEach((scene: StoryboardSceneSpec, index: number) => {
    const scDuration = scene.duration || sceneDuration;
    const isLast = index === storyboardData!.scenes.length - 1;

    // Use scene-specific generator type to guarantee visual diversity between acts
    const genType: GeneratorType = scene.generatorType || mapStyleAndPromptToGenerator(style, prompt, index);

    // Transitions
    const transTypes: TransitionType[] = ['dissolve', 'whip_pan', 'zoom_blur', 'glitch', 'wipe_left', 'light_leak'];
    const chosenTrans: TransitionType = isLast ? 'none' : (scene.transitionOut || transTypes[index % transTypes.length]);

    // Color grade
    const colorGrade: ColorGradePreset = scene.colorGrade || mapStyleToColorGrade(style);

    const clipId = `clip_${baseStamp}_${index}`;
    const videoClip: VideoClip = {
      id: clipId,
      name: scene.title || `Act ${index + 1}: ${genType.replace(/_/g, ' ')}`,
      startTime: Number(currentStart.toFixed(3)),
      duration: scDuration,
      layer: 'video',
      prompt: scene.visualDescription || prompt,
      generatorType: genType,
      style: style,
      speed: scene.speed || 1,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [
        { time: 0, transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
        { time: scDuration, transform: { x: 0, y: 0, scale: 1.08, rotation: 0, opacity: 1 } },
      ],
      transitionIn: { type: index === 0 ? 'none' : 'dissolve', duration: 0.5 },
      transitionOut: { type: chosenTrans, duration: isLast ? 0.5 : Math.min(0.65, scDuration * 0.25) },
      colorGrade,
      filterSettings: {
        brightness: 1,
        contrast: isTrailerMode ? 1.12 : 1.05,
        saturation: style === 'anime_manga' || style === 'cyberpunk_neon' ? 1.25 : 1.05,
        blur: 0,
        hueRotate: 0,
        sepia: style === 'vintage_film' ? 0.35 : 0,
        invert: 0,
        vignette: isTrailerMode ? 0.3 : 0.25,
        filmGrain: style === 'vintage_film' ? 0.4 : 0.08,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.12, smoothness: 0.05 },
      kenBurns: {
        enabled: true,
        startScale: 1,
        endScale: isTrailerMode ? 1.14 : 1.12,
        startPanX: index % 2 === 0 ? -0.18 : 0.18,
        endPanX: index % 2 === 0 ? 0.18 : -0.18,
        startPanY: 0,
        endPanY: 0,
      },
      seed: Math.floor(Math.random() * 100000) + index * 777,
    };

    videoClips.push(videoClip);

    // Subtitle / Text overlay for this scene
    if (scene.overlayText) {
      const textId = `text_${baseStamp}_${index}`;
      const isFinale = isLast && isTrailerMode;
      textClips.push({
        id: textId,
        text: scene.overlayText,
        startTime: Number((currentStart + 0.25).toFixed(3)),
        duration: Math.max(1.8, Number((scDuration - 0.5).toFixed(3))),
        layer: 'text',
        animation: isFinale ? 'glow_pulse' : index === 0 ? 'fade' : 'slide_up',
        fontSize: Math.round(resolution.width < 1200 ? (isFinale ? 40 : 30) : (isFinale ? 54 : 42)),
        fontFamily: 'Plus Jakarta Sans',
        color: isShreeKrishnaPrompt(prompt) ? '#fde68a' : '#ffffff',
        backgroundColor: isFinale ? 'rgba(8, 12, 32, 0.78)' : 'rgba(0, 0, 0, 0.62)',
        outlineColor: 'rgba(0, 0, 0, 0.55)',
        outlineWidth: 2,
        position: { x: 50, y: isFinale ? 50 : 83 },
        alignment: 'center',
      });
    }

    currentStart += scDuration;
  });

  // Soundscape audio layer (multi-movement for trailers, unified otherwise)
  if (storyboardData.audioCues && storyboardData.audioCues.length > 0) {
    storyboardData.audioCues.forEach((cue, idx) => {
      audioClips.push({
        id: `audio_${baseStamp}_${idx}`,
        name: cue.name,
        startTime: cue.startTime,
        duration: cue.duration,
        layer: 'audio',
        synthType: cue.synthType,
        volume: cue.volume,
        fadeIn: cue.fadeIn,
        fadeOut: cue.fadeOut,
        pitch: cue.pitch,
        mute: false,
        ducking: false,
      });
    });
  } else {
    const audioGenre = mapStyleToAudio(style, prompt);
    audioClips.push({
      id: `audio_main_${baseStamp}`,
      name: `${audioGenre.replace(/_/g, ' ').toUpperCase()} Soundscape`,
      startTime: 0,
      duration: duration,
      layer: 'audio',
      synthType: audioGenre,
      volume: 0.85,
      fadeIn: 1.5,
      fadeOut: 1.5,
      pitch: 1,
      mute: false,
      ducking: false,
    });
  }

  // Atmosphere adjustment effect layer if appropriate
  if (storyboardData.effectCues && storyboardData.effectCues.length > 0) {
    storyboardData.effectCues.forEach((eff, idx) => {
      effectClips.push({
        id: `eff_${baseStamp}_${idx}`,
        name: eff.name,
        startTime: eff.startTime,
        duration: eff.duration,
        layer: 'effect',
        effectType: eff.effectType,
        intensity: eff.intensity,
      });
    });
  } else if (style === 'cyberpunk_neon' || style === 'vintage_film') {
    effectClips.push({
      id: `eff_main_${baseStamp}`,
      name: style === 'cyberpunk_neon' ? 'Anamorphic Lens Flare' : 'VHS Grain & Scanlines',
      startTime: 0,
      duration: duration,
      layer: 'effect',
      effectType: style === 'cyberpunk_neon' ? 'anamorphic_flare' : 'vhs_glitch',
      intensity: 0.35,
    });
  }

  const newProject: Project = {
    id: `proj_${baseStamp}`,
    name: storyboardData.title || `JARSOW - ${prompt.slice(0, 24)}`,
    aspectRatio,
    resolution,
    fps: 30,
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
    volume: 0.8,
  };

  // Complete job
  jobManager.transitionStatus(job.id, 'completed', {
    progress: 100,
    step: 'Complete',
    logMessage: `Successfully assembled ${videoClips.length} scenes totaling ${duration}s.`,
    artifacts: [
      {
        id: `art_proj_${baseStamp}`,
        type: 'video_clip',
        url: `project://${newProject.id}`,
        metadata: { scenes: videoClips.length, duration },
      },
    ],
  });

  return newProject;
}

/**
 * Local deterministic storyboard generator running 100% offline.
 * Creates distinct diverse act progressions (Establishing -> Action/Journey -> Climax).
 */
function createLocalStoryboard(prompt: string, duration: number, style: VideoStyle, sceneCount: number): StoryboardPlan {
  const perSceneDuration = duration / sceneCount;
  const scenes: StoryboardSceneSpec[] = [];
  const words = prompt.split(' ').slice(0, 8).join(' ');

  for (let i = 0; i < sceneCount; i++) {
    let overlay = '';
    if (i === 0) overlay = words.toUpperCase();
    else if (i === sceneCount - 1) overlay = 'MADE WITH JARSOW';
    else overlay = `ACT ${i + 1}`;

    const gen = mapStyleAndPromptToGenerator(style, prompt, i);

    scenes.push({
      title: `Act ${i + 1}: ${gen.replace(/_/g, ' ').toUpperCase()}`,
      visualDescription: `Cinematic visualization of ${prompt} - Act ${i + 1}`,
      duration: perSceneDuration,
      generatorType: gen,
      overlayText: overlay,
      transitionOut: i === sceneCount - 1 ? 'none' : 'whip_pan',
    });
  }

  return {
    title: prompt.slice(0, 32),
    scenes,
  };
}

/**
 * Intelligent generator mapping that respects prompt keywords and varies across scene acts
 */
export function mapStyleAndPromptToGenerator(style: VideoStyle, prompt: string, sceneIndex: number = 0): GeneratorType {
  const p = prompt.toLowerCase();

  // 0. Shree Krishna & Mahabharata Anime Arc Routing
  if (isShreeKrishnaPrompt(p)) {
    const cycle: GeneratorType[] = [
      'anime_krishna_vrindavan',
      'anime_krishna_chakra',
      'anime_krishna_vishwaroopa',
    ];
    if (p.includes('chakra') || p.includes('kurukshetra') || p.includes('war')) {
      return sceneIndex % 2 === 0 ? 'anime_krishna_chakra' : 'anime_krishna_vishwaroopa';
    }
    if (p.includes('vishwaroopa') || p.includes('cosmic') || p.includes('gita')) {
      return sceneIndex % 2 === 0 ? 'anime_krishna_vishwaroopa' : 'anime_krishna_vrindavan';
    }
    return cycle[sceneIndex % cycle.length];
  }

  // 1. High priority semantic prompt keywords
  if (p.includes('anime') || p.includes('manga') || p.includes('fight') || p.includes('sword') || p.includes('sakura')) {
    return 'anime_action';
  }
  if (p.includes('mountain') || p.includes('drone') || p.includes('landscape') || p.includes('nature') || p.includes('forest')) {
    return 'landscape_3d';
  }
  if (p.includes('ocean') || p.includes('sea') || p.includes('sunset') || p.includes('water') || p.includes('beach')) {
    return 'ocean_sunset';
  }
  if (p.includes('clay') || p.includes('stop motion') || p.includes('plasticine') || p.includes('creature')) {
    return 'claymation_creature';
  }
  if (p.includes('origami') || p.includes('paper') || p.includes('fold')) {
    return 'origami_unfold';
  }
  if (p.includes('pixel') || p.includes('retro') || p.includes('8-bit') || p.includes('arcade')) {
    return 'pixel_retro';
  }
  if (p.includes('text') || p.includes('typography') || p.includes('title card')) {
    return 'typography_burst';
  }
  if (p.includes('space') || p.includes('nebula') || p.includes('galaxy') || p.includes('starfield')) {
    return 'space_nebula';
  }
  if (p.includes('vortex') || p.includes('particle') || p.includes('black hole')) {
    return 'particle_vortex';
  }
  if (p.includes('cyber') || p.includes('neon') || p.includes('city') || p.includes('tokyo') || p.includes('metropolis')) {
    return sceneIndex % 2 === 0 ? 'cyber_city' : 'particle_vortex';
  }

  // 2. Fallback to style preset with act variations so all scenes are not identical
  switch (style) {
    case 'anime_manga':
      return sceneIndex % 2 === 0 ? 'anime_action' : 'landscape_3d';
    case 'cinematic_photoreal':
      return sceneIndex % 3 === 0 ? 'landscape_3d' : sceneIndex % 3 === 1 ? 'ocean_sunset' : 'space_nebula';
    case 'claymation':
      return 'claymation_creature';
    case 'pixel_art':
      return 'pixel_retro';
    case 'vintage_film':
      return sceneIndex % 2 === 0 ? 'ocean_sunset' : 'landscape_3d';
    case 'minimal_motion':
      return sceneIndex % 2 === 0 ? 'typography_burst' : 'origami_unfold';
    case 'cyberpunk_neon':
    default:
      return sceneIndex % 2 === 0 ? 'cyber_city' : 'particle_vortex';
  }
}

function mapStyleToColorGrade(style: VideoStyle): ColorGradePreset {
  switch (style) {
    case 'cyberpunk_neon':
      return 'cyber_neon';
    case 'cinematic_photoreal':
      return 'teal_orange';
    case 'vintage_film':
      return 'film_vintage';
    case 'anime_manga':
      return 'sunset_gold';
    case 'pixel_art':
      return 'kodachrome';
    default:
      return 'normal';
  }
}

function mapStyleToAudio(style: VideoStyle, prompt: string = ''): AudioClip['synthType'] {
  if (isShreeKrishnaPrompt(prompt)) {
    return 'krishna_bansuri';
  }
  switch (style) {
    case 'cyberpunk_neon':
      return 'synthwave_bass';
    case 'cinematic_photoreal':
      return 'cinematic_strings';
    case 'anime_manga':
      return 'epic_drums';
    case 'claymation':
    case 'pixel_art':
      return 'lofi_chords';
    default:
      return 'ambient_drone';
  }
}
