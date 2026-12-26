/**
 * @license
 * JARSOW Studio: Core Architecture & Data Models (Phase 0 Foundation)
 */

export type ModelCapability =
  | 'story_screenplay'
  | 'character_design'
  | 'background_generation'
  | 'animation_2d'
  | 'animation_3d'
  | 'motion_interpolation'
  | 'audio_synthesis'
  | 'super_resolution';

export type ModelBackendType =
  | 'self_hosted_http'   // Self-hosted worker (FastAPI, ComfyUI, vLLM, Diffusers)
  | 'procedural_canvas'   // Local browser math-based canvas renderer (No GPU / Demo)
  | 'mock_test';          // Deterministic test harness

export interface ModelDefinition {
  id: string;
  name: string;
  version: string;
  capability: ModelCapability;
  backendType: ModelBackendType;
  description: string;
  isRealNeuralInference: boolean; // Explicit flag distinguishing genuine weights from procedural demos
  status: 'online' | 'offline' | 'unreachable' | 'development_preview';
  endpointUrl?: string;
  vramRequirementGb?: number;
  maxResolution?: { width: number; height: number };
  defaultParameters: Record<string, any>;
}

export interface InferenceRequest {
  jobId: string;
  modelId: string;
  prompt: string;
  negativePrompt?: string;
  seed: number;
  parameters: Record<string, any>;
  characterRefs?: string[];
  referenceImageUrls?: string[];
}

export interface InferenceResponse {
  jobId: string;
  modelId: string;
  success: boolean;
  isRealNeuralInference: boolean;
  artifacts: JobArtifact[];
  telemetry: {
    inferenceTimeMs: number;
    workerId?: string;
    vramUsedMb?: number;
    stepsCompleted: number;
  };
  error?: string;
}

export interface ModelAdapter {
  readonly definition: ModelDefinition;
  healthCheck(): Promise<{ isHealthy: boolean; message: string }>;
  execute(request: InferenceRequest, onProgress?: (percent: number, step: string) => void): Promise<InferenceResponse>;
}

export type JobStatus =
  | 'queued'
  | 'validating'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface JobLogEntry {
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  message: string;
  step?: string;
}

export interface JobArtifact {
  id: string;
  type: 'video_clip' | 'keyframe_image' | 'audio_track' | 'screenplay_json' | 'character_sheet';
  url: string;
  metadata?: Record<string, any>;
}

export interface GenerationJob {
  id: string;
  projectId: string;
  sceneId?: string;
  shotId?: string;
  title: string;
  prompt: string;
  styleTarget: string;
  status: JobStatus;
  progress: number; // 0 to 100
  currentStep: string;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  engineUsed: {
    modelId: string;
    modelName: string;
    backendType: ModelBackendType;
    isRealNeuralInference: boolean;
  };
  inputParameters: Record<string, any>;
  artifacts: JobArtifact[];
  logs: JobLogEntry[];
  error?: {
    code: string;
    message: string;
    stack?: string;
  };
}

export interface CharacterProfile {
  id: string;
  name: string;
  archetype: string;
  description: string;
  visualIdentityPrompt: string;
  turnaroundSheetUrl?: string;
  voiceProfile?: {
    pitch: number;
    timbre: string;
    accent: string;
  };
  seed: number;
}

export interface ProductionShot {
  id: string;
  shotNumber: number;
  title: string;
  prompt: string;
  cameraMovement: 'static' | 'pan_left' | 'pan_right' | 'tilt_up' | 'tilt_down' | 'dolly_in' | 'dolly_out' | 'crane' | 'orbit';
  focalLengthMm: number;
  durationSeconds: number;
  charactersInShot: string[]; // Character IDs
  backgroundStyle: string;
  transitionToNext: 'none' | 'cut' | 'dissolve' | 'wipe' | 'whip_pan';
  renderedAssetUrl?: string;
}

export interface ProductionScene {
  id: string;
  sceneNumber: number;
  title: string;
  setting: string;
  narrativeDescription: string;
  targetDurationSeconds: number;
  shots: ProductionShot[];
}

export interface ProductionEpisode {
  id: string;
  episodeNumber: number;
  title: string;
  synopsis: string;
  scenes: ProductionScene[];
}

export interface JarsowProject {
  id: string;
  name: string;
  vision: {
    format: 'short_film' | 'episode_15m' | 'episode_30m' | 'feature_movie';
    artStyle: '2d_hand_drawn_anime' | '3d_anime' | 'hybrid_2d_3d' | 'experimental';
    targetResolution: { width: number; height: number; label: string };
    targetFps: 24 | 30 | 60;
  };
  synopsis: string;
  characters: CharacterProfile[];
  episodes: ProductionEpisode[];
  createdAt: number;
  updatedAt: number;
  version: number;
}
