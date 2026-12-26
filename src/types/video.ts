export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5' | '21:9';

export type ResolutionPreset = {
  label: string;
  width: number;
  height: number;
  aspectRatio: AspectRatio;
  category: '720p HD' | '1080p FHD' | '4K UHD' | 'Social' | 'Cinema';
};

export const RESOLUTION_PRESETS: Record<AspectRatio, ResolutionPreset[]> = {
  '16:9': [
    { label: 'YouTube / TV 1080p FHD (1920×1080)', width: 1920, height: 1080, aspectRatio: '16:9', category: '1080p FHD' },
    { label: 'YouTube / TV 4K UHD (3840×2160)', width: 3840, height: 2160, aspectRatio: '16:9', category: '4K UHD' },
    { label: 'Standard 720p HD (1280×720)', width: 1280, height: 720, aspectRatio: '16:9', category: '720p HD' },
  ],
  '9:16': [
    { label: 'Reels / TikTok / Shorts FHD (1080×1920)', width: 1080, height: 1920, aspectRatio: '9:16', category: '1080p FHD' },
    { label: 'Vertical 4K (2160×3840)', width: 2160, height: 3840, aspectRatio: '9:16', category: '4K UHD' },
    { label: 'Vertical 720p (720×1280)', width: 720, height: 1280, aspectRatio: '9:16', category: '720p HD' },
  ],
  '1:1': [
    { label: 'Instagram Square HD (1080×1080)', width: 1080, height: 1080, aspectRatio: '1:1', category: '1080p FHD' },
    { label: 'Square 4K (2160×2160)', width: 2160, height: 2160, aspectRatio: '1:1', category: '4K UHD' },
  ],
  '4:5': [
    { label: 'Social Portrait (1080×1350)', width: 1080, height: 1350, aspectRatio: '4:5', category: 'Social' },
  ],
  '21:9': [
    { label: 'Cinematic Anamorphic Ultrawide (2560×1080)', width: 2560, height: 1080, aspectRatio: '21:9', category: 'Cinema' },
  ],
};

export type TransitionType =
  | 'none'
  | 'dissolve'
  | 'whip_pan'
  | 'zoom_blur'
  | 'wipe_left'
  | 'wipe_circle'
  | 'glitch'
  | 'light_leak';

export type GeneratorType =
  | 'landscape_3d'
  | 'cyber_city'
  | 'anime_action'
  | 'sakuga_water_slash'
  | 'sakuga_flame_arc'
  | 'sakuga_thunder_flash'
  | 'sakuga_mist_veil'
  | 'anime_krishna_vrindavan'
  | 'anime_krishna_chakra'
  | 'anime_krishna_vishwaroopa'
  | 'space_nebula'
  | 'ocean_sunset'
  | 'claymation_creature'
  | 'origami_unfold'
  | 'pixel_retro'
  | 'typography_burst'
  | 'particle_vortex'
  | 'procedural_fluid';

export type VideoStyle =
  | 'cinematic_photoreal'
  | 'anime_manga'
  | 'cyberpunk_neon'
  | 'claymation'
  | 'watercolor'
  | 'pixel_art'
  | 'vintage_film'
  | 'minimal_motion';

export type ColorGradePreset =
  | 'normal'
  | 'teal_orange'
  | 'cyber_neon'
  | 'film_vintage'
  | 'monochrome_noir'
  | 'sunset_gold'
  | 'bleach_bypass'
  | 'kodachrome';

export type Transform = {
  x: number; // percentage offset -50% to 50%
  y: number;
  scale: number; // 0.1 to 5
  rotation: number; // in degrees
  opacity: number; // 0 to 1
};

export type Keyframe = {
  time: number; // in seconds relative to clip start
  transform: Transform;
};

export type FilterSettings = {
  brightness: number; // 0.5 to 2 (1 is default)
  contrast: number; // 0.5 to 2
  saturation: number; // 0 to 2
  blur: number; // 0 to 20 px
  hueRotate: number; // 0 to 360 deg
  sepia: number; // 0 to 1
  invert: number; // 0 to 1
  vignette: number; // 0 to 1
  filmGrain: number; // 0 to 1
};

export type ChromaKeySettings = {
  enabled: boolean;
  color: string; // hex like #00ff00
  tolerance: number; // 0.05 to 0.5
  smoothness: number; // 0.01 to 0.2
};

export type KenBurnsSettings = {
  enabled: boolean;
  startScale: number;
  endScale: number;
  startPanX: number;
  endPanX: number;
  startPanY: number;
  endPanY: number;
};

export type ImageAtmosphereType =
  | 'none'
  | 'embers'
  | 'fireflies'
  | 'rain'
  | 'sakura'
  | 'divine_rays'
  | 'dust_motes';

export type VideoClip = {
  id: string;
  name: string;
  startTime: number; // in seconds on timeline
  duration: number; // in seconds
  layer: 'video' | 'broll';
  prompt: string;
  generatorType: GeneratorType;
  style: VideoStyle;
  speed: number; // 0.1x to 10x
  volume: number; // 0 to 1
  blendMode: GlobalCompositeOperation;
  transform: Transform;
  keyframes: Keyframe[];
  transitionIn: { type: TransitionType; duration: number };
  transitionOut: { type: TransitionType; duration: number };
  colorGrade: ColorGradePreset;
  filterSettings: FilterSettings;
  chromaKey: ChromaKeySettings;
  kenBurns: KenBurnsSettings;
  customImageData?: string; // Base64 or uploaded URL if user provided an image
  imageAtmosphere?: ImageAtmosphereType; // Animated particle/ray layer composited over still AI images
  imageAtmosphereIntensity?: number; // 0 to 1
  seed: number;
};

export type TextAnimationType =
  | 'none'
  | 'typewriter'
  | 'fade'
  | 'bounce'
  | 'slide_up'
  | 'glow_pulse'
  | 'kinetic_zoom';

export type TextOverlayClip = {
  id: string;
  text: string;
  startTime: number;
  duration: number;
  layer: 'text';
  animation: TextAnimationType;
  fontSize: number;
  fontFamily: string;
  color: string;
  backgroundColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
  position: { x: number; y: number }; // percentage 0 to 100
  alignment: 'center' | 'left' | 'right';
  letterSpacing?: number;
};

export type AudioSynthType =
  | 'krishna_bansuri'
  | 'synthwave_bass'
  | 'cinematic_strings'
  | 'lofi_chords'
  | 'ambient_drone'
  | 'epic_drums'
  | 'nature_rain'
  | 'custom_upload';

export type AudioClip = {
  id: string;
  name: string;
  startTime: number;
  duration: number;
  layer: 'audio';
  synthType: AudioSynthType;
  volume: number; // 0 to 1
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  pitch: number; // 0.5 to 2
  mute: boolean;
  ducking: boolean;
  audioUrl?: string;
};

export type EffectOverlayClip = {
  id: string;
  name: string;
  startTime: number;
  duration: number;
  layer: 'effect';
  effectType: 'vhs_glitch' | 'film_grain' | 'light_leak' | 'anamorphic_flare' | 'rain_drops' | 'matrix_code' | 'rgb_split';
  intensity: number; // 0 to 1
};

export type Project = {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  resolution: ResolutionPreset;
  fps: 24 | 30 | 60;
  duration: number; // total duration in seconds (can be 5s to 900s / 15m)
  currentTime: number; // playhead position
  isPlaying: boolean;
  loop: boolean;
  videoClips: VideoClip[];
  brollClips: VideoClip[];
  textClips: TextOverlayClip[];
  audioClips: AudioClip[];
  effectClips: EffectOverlayClip[];
  selectedClipId: string | null;
  selectedLayer: 'video' | 'broll' | 'text' | 'audio' | 'effect' | null;
  timelineZoom: number; // px per second
  snapToGrid: boolean;
  volume: number;
};

export type ExportOptions = {
  resolution: ResolutionPreset;
  fps: 24 | 30 | 60;
  format: 'webm' | 'mp4' | 'gif';
  quality: 'standard' | 'high' | 'ultra_4k';
};
