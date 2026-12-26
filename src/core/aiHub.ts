import {
  AIOrchestrationMode,
  AIProviderId,
  AIProviderMetadata,
  AIProviderResult,
  AIProviderRole,
  NormalizedAIAudioCue,
  NormalizedAIScene,
  NormalizedAIStoryboard,
} from '../types/aiHub';
import {
  AudioClip,
  ColorGradePreset,
  GeneratorType,
  Project,
  RESOLUTION_PRESETS,
  TransitionType,
  VideoStyle,
} from '../types/video';
import {
  StoryboardPlan,
  StoryboardSceneSpec,
  mapStyleAndPromptToGenerator,
} from '../engine/promptDirector';

export const AI_PROVIDER_IDS: readonly AIProviderId[] = ['gemini', 'chatgpt', 'claude'] as const;

export const AI_PROVIDERS: Record<AIProviderId, AIProviderMetadata> = {
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    platformName: 'Google Gemini',
    webUrl: 'https://gemini.google.com/app',
    freeTierSummary: 'Free web chat + Gemini API free tier (gemini-helium)',
    defaultRole: 'visual_director',
    roleLabel: 'Visual Director',
    strengths: 'Scene choreography, camera motion, lighting & timing',
    defaultModel: 'gemini-helium',
    envKeyName: 'GEMINI_API_KEY',
  },
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    platformName: 'OpenAI ChatGPT',
    webUrl: 'https://chatgpt.com/',
    freeTierSummary: 'Free web chat companion + server API connector',
    defaultRole: 'dialogue_hook_writer',
    roleLabel: 'Hook & Dialogue Writer',
    strengths: 'Punchy subtitles, viral hooks, titles & beat transitions',
    defaultModel: 'gpt-4o-mini',
    envKeyName: 'OPENAI_API_KEY',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    platformName: 'Anthropic Claude',
    webUrl: 'https://claude.ai/new',
    freeTierSummary: 'Free web chat companion + server API connector',
    defaultRole: 'continuity_critic',
    roleLabel: 'Continuity & Pacing Critic',
    strengths: 'Story coherence, character consistency, color & audio cues',
    defaultModel: 'claude-3-5-haiku-latest',
    envKeyName: 'ANTHROPIC_API_KEY',
  },
};

export const VALID_GENERATOR_TYPES = new Set<GeneratorType>([
  'landscape_3d',
  'cyber_city',
  'anime_action',
  'anime_krishna_vrindavan',
  'anime_krishna_chakra',
  'anime_krishna_vishwaroopa',
  'space_nebula',
  'ocean_sunset',
  'claymation_creature',
  'origami_unfold',
  'pixel_retro',
  'typography_burst',
  'particle_vortex',
  'procedural_fluid',
]);

export const VALID_TRANSITIONS = new Set<TransitionType>([
  'none',
  'dissolve',
  'whip_pan',
  'zoom_blur',
  'wipe_left',
  'wipe_circle',
  'glitch',
  'light_leak',
]);

export const VALID_COLOR_GRADES = new Set<ColorGradePreset>([
  'normal',
  'teal_orange',
  'cyber_neon',
  'film_vintage',
  'monochrome_noir',
  'sunset_gold',
  'bleach_bypass',
  'kodachrome',
]);

export const VALID_AUDIO_SYNTHS = new Set<AudioClip['synthType']>([
  'krishna_bansuri',
  'synthwave_bass',
  'cinematic_strings',
  'lofi_chords',
  'ambient_drone',
  'epic_drums',
  'nature_rain',
]);

export function isValidProviderId(value: unknown): value is AIProviderId {
  return value === 'gemini' || value === 'chatgpt' || value === 'claude';
}

export function isValidOrchestrationMode(value: unknown): value is AIOrchestrationMode {
  return value === 'parallel_roles' || value === 'fastest_first' || value === 'compare_all';
}

export function sanitizeProviderList(input: unknown): AIProviderId[] {
  if (!Array.isArray(input)) return [...AI_PROVIDER_IDS];
  const seen = new Set<AIProviderId>();
  for (const item of input) {
    if (isValidProviderId(item)) seen.add(item);
  }
  return seen.size > 0 ? Array.from(seen) : [...AI_PROVIDER_IDS];
}

export function getRoleForProvider(
  providerId: AIProviderId,
  mode: AIOrchestrationMode
): AIProviderRole {
  if (mode === 'fastest_first' || mode === 'compare_all') {
    return 'general_director';
  }
  return AI_PROVIDERS[providerId].defaultRole;
}

export function buildSystemPromptForRole(
  role: AIProviderRole,
  duration: number,
  style: string,
  sceneCount: number
): string {
  const sharedSchema = `Respond ONLY with valid JSON (no markdown commentary outside JSON):
{
  "title": "Short project title",
  "mood": "cinematic",
  "hookLine": "Opening hook subtitle",
  "continuityNotes": ["Short continuity rule 1", "Short continuity rule 2"],
  "audioTrack": { "synthType": "krishna_bansuri" | "synthwave_bass" | "cinematic_strings" | "lofi_chords" | "ambient_drone" | "epic_drums" | "nature_rain", "tempo": 110, "vibe": "short mood" },
  "scenes": [
    {
      "title": "Scene title",
      "visualDescription": "Concise visual animation instruction",
      "generatorType": "landscape_3d" | "cyber_city" | "anime_action" | "anime_krishna_vrindavan" | "anime_krishna_chakra" | "anime_krishna_vishwaroopa" | "space_nebula" | "ocean_sunset" | "claymation_creature" | "origami_unfold" | "pixel_retro" | "typography_burst" | "particle_vortex" | "procedural_fluid",
      "duration": ${Number((duration / Math.max(1, sceneCount)).toFixed(2))},
      "overlayText": "Short on-screen caption (max 7 words)",
      "transitionOut": "none" | "dissolve" | "whip_pan" | "zoom_blur" | "wipe_left" | "wipe_circle" | "glitch" | "light_leak",
      "colorGrade": "normal" | "teal_orange" | "cyber_neon" | "film_vintage" | "monochrome_noir" | "sunset_gold" | "bleach_bypass" | "kodachrome",
      "speed": 1.0
    }
  ]
}
Target total duration: ${duration}s across ${sceneCount} scenes. Style: "${style}".`;

  switch (role) {
    case 'visual_director':
      return `You are the Lead Visual Director for JARSOW AI Animation Studio.
Focus on striking cinematography, dynamic shot pacing, generatorType variety, lighting color grades, and motion speed ramps.
${sharedSchema}`;
    case 'dialogue_hook_writer':
      return `You are the Hook, Title & On-Screen Copywriter for JARSOW AI Animation Studio.
Focus on memorable project titles, high-retention opening hooks, crisp overlayText captions (2-7 words per scene), and energetic transition rhythm.
${sharedSchema}`;
    case 'continuity_critic':
      return `You are the Story Continuity, Character Consistency & Soundscape Director for JARSOW AI Animation Studio.
Focus on narrative arc coherence across all scenes, consistent color grading, detailed continuityNotes, and fitting audioTrack synthType selection.
${sharedSchema}`;
    case 'general_director':
    default:
      return `You are a Hollywood & Anime Film Director for JARSOW AI Animation Studio.
Deliver a complete, balanced multi-scene storyboard with vivid descriptions, crisp captions, pacing, transitions, and soundscape cues.
${sharedSchema}`;
  }
}

export function buildCompanionPromptPack(params: {
  prompt: string;
  duration: number;
  style: VideoStyle;
  aspectRatio: string;
  mode: AIOrchestrationMode;
}): Record<AIProviderId, { role: AIProviderRole; roleTitle: string; webUrl: string; promptText: string }> {
  const sceneCount = Math.max(1, Math.min(16, Math.round(params.duration / 6)));
  const buildEntry = (id: AIProviderId) => {
    const meta = AI_PROVIDERS[id];
    const role = getRoleForProvider(id, params.mode);
    const system = buildSystemPromptForRole(role, params.duration, params.style, sceneCount);
    const roleTitle =
      role === 'general_director' ? 'Complete Storyboard Director' : meta.roleLabel;
    const promptText = `${system}

User Video Brief:
"${params.prompt.trim()}"
Aspect Ratio: ${params.aspectRatio}`;
    return {
      role,
      roleTitle,
      webUrl: meta.webUrl,
      promptText,
    };
  };

  return {
    gemini: buildEntry('gemini'),
    chatgpt: buildEntry('chatgpt'),
    claude: buildEntry('claude'),
  };
}

function extractJsonCandidate(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Check fenced markdown code blocks first
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    const candidate = fenceMatch[1].trim();
    if (candidate.startsWith('{') || candidate.startsWith('[')) {
      return candidate;
    }
  }

  // 2. Check full body or outermost braces
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    return trimmed.slice(firstBracket, lastBracket + 1);
  }

  return null;
}

function normalizeSceneObject(raw: any, index: number, fallbackDuration: number): NormalizedAIScene | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 80) : `Scene ${index + 1}`;
  const visualDescription =
    typeof raw.visualDescription === 'string' && raw.visualDescription.trim()
      ? raw.visualDescription.trim().slice(0, 400)
      : typeof raw.description === 'string' && raw.description.trim()
      ? raw.description.trim().slice(0, 400)
      : title;
  const durationNum = Number(raw.duration);
  const duration = Number.isFinite(durationNum) && durationNum > 0.4 ? durationNum : fallbackDuration;

  return {
    title,
    visualDescription,
    generatorType: typeof raw.generatorType === 'string' ? raw.generatorType.trim() : '',
    duration,
    overlayText:
      typeof raw.overlayText === 'string' && raw.overlayText.trim()
        ? raw.overlayText.trim().slice(0, 90)
        : typeof raw.caption === 'string' && raw.caption.trim()
        ? raw.caption.trim().slice(0, 90)
        : undefined,
    transitionOut: typeof raw.transitionOut === 'string' ? raw.transitionOut.trim() : undefined,
    colorGrade: typeof raw.colorGrade === 'string' ? raw.colorGrade.trim() : undefined,
    camera: typeof raw.camera === 'string' ? raw.camera.trim() : undefined,
    speed:
      typeof raw.speed === 'number' && Number.isFinite(raw.speed)
        ? Math.max(0.25, Math.min(3, raw.speed))
        : undefined,
  };
}

/**
 * Safely parses raw output from Gemini, ChatGPT, or Claude (JSON, markdown JSON block,
 * or plain bulleted/numbered scene notes) into a normalized storyboard object.
 */
export function parseProviderOutput(
  rawText: string,
  targetDuration: number = 15
): NormalizedAIStoryboard | null {
  const cleaned = rawText.trim();
  if (!cleaned) return null;

  const defaultSceneDur = Math.max(2, Number((targetDuration / 4).toFixed(2)));
  const jsonStr = extractJsonCandidate(cleaned);

  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed)) {
        const scenes = parsed
          .map((item, i) => normalizeSceneObject(item, i, defaultSceneDur))
          .filter((s): s is NormalizedAIScene => s !== null);
        if (scenes.length > 0) return { scenes };
      } else if (parsed && typeof parsed === 'object') {
        const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
        const scenes = rawScenes
          .map((item: any, i: number) => normalizeSceneObject(item, i, defaultSceneDur))
          .filter((s: NormalizedAIScene | null): s is NormalizedAIScene => s !== null);

        const continuityNotes = Array.isArray(parsed.continuityNotes)
          ? parsed.continuityNotes.filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 8)
          : undefined;

        const characterNotes = Array.isArray(parsed.characterNotes)
          ? parsed.characterNotes.filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 8)
          : undefined;

        const audioTrack: NormalizedAIAudioCue | undefined =
          parsed.audioTrack && typeof parsed.audioTrack === 'object'
            ? {
                name: typeof parsed.audioTrack.name === 'string' ? parsed.audioTrack.name : undefined,
                genre: typeof parsed.audioTrack.genre === 'string' ? parsed.audioTrack.genre : undefined,
                synthType: typeof parsed.audioTrack.synthType === 'string' ? parsed.audioTrack.synthType : undefined,
                tempo: typeof parsed.audioTrack.tempo === 'number' ? parsed.audioTrack.tempo : undefined,
                vibe: typeof parsed.audioTrack.vibe === 'string' ? parsed.audioTrack.vibe : undefined,
              }
            : undefined;

        return {
          title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 80) : undefined,
          mood: typeof parsed.mood === 'string' ? parsed.mood.trim().slice(0, 40) : undefined,
          hookLine: typeof parsed.hookLine === 'string' ? parsed.hookLine.trim().slice(0, 120) : undefined,
          continuityNotes,
          characterNotes,
          audioTrack,
          scenes: scenes.length > 0 ? scenes : undefined,
        };
      }
    } catch {
      // Fall through to plain-text outline parser
    }
  }

  // Plain-text fallback: extract numbered/bulleted lines or sentence chunks
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|scene\s*\d+:?|act\s*\d+:?)\s*/i, '').trim())
    .filter((l) => l.length >= 6);

  if (lines.length === 0) return null;

  const usableLines = lines.slice(0, 12);
  const perLine = Number((targetDuration / usableLines.length).toFixed(2));
  const scenes: NormalizedAIScene[] = usableLines.map((line, i) => {
    const colonIdx = line.indexOf(':');
    const hasHeading = colonIdx > 2 && colonIdx < 48;
    const title = hasHeading ? line.slice(0, colonIdx).trim() : `Scene ${i + 1}`;
    const desc = hasHeading ? line.slice(colonIdx + 1).trim() || title : line;
    return {
      title: title.slice(0, 70),
      visualDescription: desc.slice(0, 350),
      generatorType: '',
      duration: perLine,
      overlayText: desc.split(/\s+/).slice(0, 6).join(' ').toUpperCase(),
    };
  });

  return {
    title: scenes[0]?.title,
    continuityNotes: usableLines.slice(0, 4),
    scenes,
  };
}

function mapGenreToAudioSynth(raw: string | undefined, style: VideoStyle): AudioClip['synthType'] {
  if (!raw) {
    if (style === 'cyberpunk_neon') return 'synthwave_bass';
    if (style === 'cinematic_photoreal') return 'cinematic_strings';
    if (style === 'anime_manga') return 'epic_drums';
    if (style === 'claymation' || style === 'pixel_art') return 'lofi_chords';
    return 'ambient_drone';
  }
  const lower = raw.toLowerCase();
  if (VALID_AUDIO_SYNTHS.has(lower as AudioClip['synthType'])) {
    return lower as AudioClip['synthType'];
  }
  if (lower.includes('bansuri') || lower.includes('flute') || lower.includes('krishna')) return 'krishna_bansuri';
  if (lower.includes('synth') || lower.includes('cyber')) return 'synthwave_bass';
  if (lower.includes('drum') || lower.includes('epic') || lower.includes('action')) return 'epic_drums';
  if (lower.includes('lofi') || lower.includes('retro') || lower.includes('chill')) return 'lofi_chords';
  if (lower.includes('rain') || lower.includes('nature')) return 'nature_rain';
  if (lower.includes('string') || lower.includes('orchestr') || lower.includes('cinem')) return 'cinematic_strings';
  return 'ambient_drone';
}

function normalizeGenerator(raw: string | undefined, style: VideoStyle, prompt: string, index: number): GeneratorType {
  if (raw && VALID_GENERATOR_TYPES.has(raw as GeneratorType)) {
    return raw as GeneratorType;
  }
  return mapStyleAndPromptToGenerator(style, `${prompt} ${raw || ''}`, index);
}

function normalizeTransition(raw: string | undefined, isLast: boolean, index: number): TransitionType {
  if (isLast) return 'none';
  if (raw === 'crossfade') return 'dissolve';
  if (raw && VALID_TRANSITIONS.has(raw as TransitionType)) {
    return raw as TransitionType;
  }
  const defaults: TransitionType[] = ['dissolve', 'whip_pan', 'zoom_blur', 'light_leak'];
  return defaults[index % defaults.length];
}

function normalizeColorGrade(raw: string | undefined, style: VideoStyle): ColorGradePreset {
  if (raw && VALID_COLOR_GRADES.has(raw as ColorGradePreset)) {
    return raw as ColorGradePreset;
  }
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

export interface MergedAIPlan {
  storyboard: StoryboardPlan;
  audioSynth: AudioClip['synthType'];
  contributors: AIProviderId[];
  continuityNotes: string[];
  hookLine?: string;
}

/**
 * Merges successful outputs from Gemini, ChatGPT, and Claude into one coherent JARSOW StoryboardPlan.
 * - Uses Gemini (or first provider with scenes) as structural scene backbone.
 * - Enriches project title, opening hook, overlay captions, and transitions from ChatGPT.
 * - Enriches continuity notes, color harmony, and soundscape cues from Claude.
 * - Normalizes scene durations strictly to sum to `targetDuration`.
 */
export function mergeProviderResults(
  results: AIProviderResult[],
  fallbackPrompt: string,
  targetDuration: number,
  style: VideoStyle
): MergedAIPlan | null {
  const usable = results.filter(
    (r) => (r.status === 'success' || r.status === 'cached') && r.storyboard
  );
  if (usable.length === 0) return null;

  const byId = new Map<AIProviderId, AIProviderResult>();
  for (const r of usable) byId.set(r.providerId, r);

  const gemini = byId.get('gemini');
  const chatgpt = byId.get('chatgpt');
  const claude = byId.get('claude');

  const sceneSource =
    [gemini, claude, chatgpt].find((r) => r?.storyboard?.scenes && r.storyboard.scenes.length > 0) ||
    usable.find((r) => r.storyboard?.scenes && r.storyboard.scenes.length > 0);

  if (!sceneSource || !sceneSource.storyboard?.scenes?.length) {
    return null;
  }

  const baseScenes = sceneSource.storyboard.scenes;
  const captionScenes = chatgpt?.storyboard?.scenes;
  const criticScenes = claude?.storyboard?.scenes;

  const rawDurationSum = baseScenes.reduce(
    (acc, s) => acc + (Number.isFinite(s.duration) && s.duration > 0 ? s.duration : 1),
    0
  );

  let accumulated = 0;
  const mergedScenes: StoryboardSceneSpec[] = baseScenes.map((scene, idx) => {
    const isLast = idx === baseScenes.length - 1;
    const rawDur = Number.isFinite(scene.duration) && scene.duration > 0 ? scene.duration : 1;
    const scaledDur = isLast
      ? Number(Math.max(0.5, targetDuration - accumulated).toFixed(3))
      : Number(Math.max(0.5, (rawDur / rawDurationSum) * targetDuration).toFixed(3));
    accumulated += scaledDur;

    const chatgptScene = captionScenes?.[idx];
    const claudeScene = criticScenes?.[idx];

    const overlayText =
      (idx === 0 && chatgpt?.storyboard?.hookLine) ||
      chatgptScene?.overlayText ||
      scene.overlayText ||
      claudeScene?.overlayText;

    const chosenColorRaw = claudeScene?.colorGrade || scene.colorGrade || chatgptScene?.colorGrade;
    const chosenTransRaw = chatgptScene?.transitionOut || scene.transitionOut || claudeScene?.transitionOut;

    return {
      title: chatgptScene?.title && sceneSource.providerId !== 'chatgpt'
        ? scene.title || chatgptScene.title
        : scene.title,
      visualDescription: scene.visualDescription,
      duration: scaledDur,
      generatorType: normalizeGenerator(
        scene.generatorType,
        style,
        `${fallbackPrompt} ${scene.title} ${scene.visualDescription}`,
        idx
      ),
      overlayText,
      transitionOut: normalizeTransition(chosenTransRaw, isLast, idx),
      colorGrade: normalizeColorGrade(chosenColorRaw, style),
      speed: scene.speed || claudeScene?.speed || 1,
    };
  });

  const title =
    chatgpt?.storyboard?.title ||
    gemini?.storyboard?.title ||
    claude?.storyboard?.title ||
    fallbackPrompt.slice(0, 38);

  const audioRaw =
    claude?.storyboard?.audioTrack?.synthType ||
    claude?.storyboard?.audioTrack?.genre ||
    gemini?.storyboard?.audioTrack?.synthType ||
    gemini?.storyboard?.audioTrack?.genre ||
    chatgpt?.storyboard?.audioTrack?.synthType ||
    chatgpt?.storyboard?.audioTrack?.genre;

  const continuityNotes = Array.from(
    new Set([
      ...(claude?.storyboard?.continuityNotes || []),
      ...(claude?.storyboard?.characterNotes || []),
      ...(gemini?.storyboard?.continuityNotes || []),
      ...(chatgpt?.storyboard?.continuityNotes || []),
    ])
  ).slice(0, 10);

  return {
    storyboard: {
      title,
      scenes: mergedScenes,
    },
    audioSynth: mapGenreToAudioSynth(audioRaw, style),
    contributors: usable.map((r) => r.providerId),
    continuityNotes,
    hookLine: chatgpt?.storyboard?.hookLine || gemini?.storyboard?.hookLine || claude?.storyboard?.hookLine,
  };
}

export function buildProjectFromMergedPlan(
  merged: MergedAIPlan,
  params: {
    duration: number;
    style: VideoStyle;
    aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9';
  }
): Project {
  const resolution = RESOLUTION_PRESETS[params.aspectRatio][0];
  const baseStamp = Date.now();
  let cursor = 0;

  const videoClips = merged.storyboard.scenes.map((scene, index) => {
    const scDur = scene.duration;
    const isLast = index === merged.storyboard.scenes.length - 1;
    const clip = {
      id: `clip_${baseStamp}_${index}`,
      name: scene.title,
      startTime: Number(cursor.toFixed(3)),
      duration: scDur,
      layer: 'video' as const,
      prompt: scene.visualDescription,
      generatorType: scene.generatorType,
      style: params.style,
      speed: scene.speed || 1,
      volume: 1,
      blendMode: 'source-over' as GlobalCompositeOperation,
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [
        { time: 0, transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
        { time: scDur, transform: { x: 0, y: 0, scale: 1.09, rotation: 0, opacity: 1 } },
      ],
      transitionIn: { type: (index === 0 ? 'none' : 'dissolve') as TransitionType, duration: 0.5 },
      transitionOut: {
        type: (isLast ? 'none' : scene.transitionOut || 'dissolve') as TransitionType,
        duration: isLast ? 0.5 : Math.min(0.65, scDur * 0.25),
      },
      colorGrade: scene.colorGrade || 'normal',
      filterSettings: {
        brightness: 1,
        contrast: 1.1,
        saturation: params.style === 'anime_manga' || params.style === 'cyberpunk_neon' ? 1.25 : 1.08,
        blur: 0,
        hueRotate: 0,
        sepia: params.style === 'vintage_film' ? 0.35 : 0,
        invert: 0,
        vignette: 0.28,
        filmGrain: params.style === 'vintage_film' ? 0.35 : 0.08,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.12, smoothness: 0.05 },
      kenBurns: {
        enabled: true,
        startScale: 1,
        endScale: 1.12,
        startPanX: index % 2 === 0 ? -0.15 : 0.15,
        endPanX: index % 2 === 0 ? 0.15 : -0.15,
        startPanY: 0,
        endPanY: 0,
      },
      seed: ((baseStamp + index * 997) % 90000) + 1000,
    };
    cursor += scDur;
    return clip;
  });

  cursor = 0;
  const textClips = merged.storyboard.scenes
    .map((scene, index) => {
      const start = cursor;
      cursor += scene.duration;
      if (!scene.overlayText) return null;
      const isLast = index === merged.storyboard.scenes.length - 1;
      return {
        id: `text_${baseStamp}_${index}`,
        text: scene.overlayText,
        startTime: Number((start + 0.2).toFixed(3)),
        duration: Math.max(1.2, Number((scene.duration - 0.4).toFixed(3))),
        layer: 'text' as const,
        animation: (isLast ? 'glow_pulse' : index === 0 ? 'fade' : 'slide_up') as 'glow_pulse' | 'fade' | 'slide_up',
        fontSize: resolution.width < 1200 ? 30 : isLast ? 48 : 38,
        fontFamily: 'Plus Jakarta Sans',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        outlineColor: 'rgba(0, 0, 0, 0.55)',
        outlineWidth: 2,
        position: { x: 50, y: isLast ? 50 : 82 },
        alignment: 'center' as const,
      };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  return {
    id: `proj_aihub_${baseStamp}`,
    name: merged.storyboard.title || 'Multi-AI Production',
    aspectRatio: params.aspectRatio,
    resolution,
    fps: 30,
    duration: params.duration,
    currentTime: 0,
    isPlaying: false,
    loop: false,
    videoClips,
    brollClips: [],
    textClips,
    audioClips: [
      {
        id: `audio_aihub_${baseStamp}`,
        name: `${merged.audioSynth.replace(/_/g, ' ').toUpperCase()} Soundscape`,
        startTime: 0,
        duration: params.duration,
        layer: 'audio',
        synthType: merged.audioSynth,
        volume: 0.85,
        fadeIn: 1.0,
        fadeOut: 1.2,
        pitch: 1.0,
        mute: false,
        ducking: false,
      },
    ],
    effectClips:
      params.style === 'cyberpunk_neon' || params.style === 'vintage_film'
        ? [
            {
              id: `eff_aihub_${baseStamp}`,
              name: params.style === 'cyberpunk_neon' ? 'Anamorphic Lens Flare' : 'VHS Film Grain',
              startTime: 0,
              duration: params.duration,
              layer: 'effect',
              effectType: params.style === 'cyberpunk_neon' ? 'anamorphic_flare' : 'vhs_glitch',
              intensity: 0.35,
            },
          ]
        : [],
    selectedClipId: videoClips[0]?.id || null,
    selectedLayer: 'video',
    timelineZoom: Math.max(12, Math.min(100, Math.round(900 / params.duration))),
    snapToGrid: true,
    volume: 0.8,
  };
}

// Lightweight local cache to save free-tier AI quota & speed up repeated runs
export const AI_HUB_CACHE_KEY = 'jarsow_ai_hub_cache_v1';
const MAX_CACHE_ENTRIES = 20;

export interface AIHubCacheEntry {
  key: string;
  createdAt: number;
  results: AIProviderResult[];
}

export function buildHubCacheKey(params: {
  prompt: string;
  duration: number;
  style: string;
  providers: AIProviderId[];
  mode: AIOrchestrationMode;
}): string {
  const sortedProviders = [...params.providers].sort().join(',');
  return [
    params.prompt.trim().toLowerCase().replace(/\s+/g, ' '),
    String(params.duration),
    params.style,
    params.mode,
    sortedProviders,
  ].join('|');
}

export interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readHubCacheEntry(
  key: string,
  storage?: SimpleStorage
): AIHubCacheEntry | null {
  const target = storage || (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return null;
  try {
    const raw = target.getItem(AI_HUB_CACHE_KEY);
    if (!raw) return null;
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return null;
    const match = entries.find((e) => e && e.key === key && Array.isArray(e.results));
    return match || null;
  } catch {
    return null;
  }
}

export function writeHubCacheEntry(
  key: string,
  results: AIProviderResult[],
  storage?: SimpleStorage
): void {
  const usable = results.filter((r) => r.status === 'success' && r.storyboard);
  if (usable.length === 0) return;
  const target = storage || (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    const existingRaw = target.getItem(AI_HUB_CACHE_KEY);
    const existing: AIHubCacheEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
    const filtered = Array.isArray(existing) ? existing.filter((e) => e && e.key !== key) : [];
    const next: AIHubCacheEntry[] = [
      { key, createdAt: Date.now(), results: usable.map((r) => ({ ...r, source: 'cache' as const })) },
      ...filtered,
    ].slice(0, MAX_CACHE_ENTRIES);
    target.setItem(AI_HUB_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
