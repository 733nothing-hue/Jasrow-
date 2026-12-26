export type AIProviderId = 'gemini' | 'chatgpt' | 'claude';

export type AIOrchestrationMode = 'parallel_roles' | 'fastest_first' | 'compare_all';

export type AIProviderRole =
  | 'visual_director'
  | 'dialogue_hook_writer'
  | 'continuity_critic'
  | 'general_director';

export type AIProviderRunStatus =
  | 'idle'
  | 'running'
  | 'success'
  | 'not_configured'
  | 'rate_limited'
  | 'timeout'
  | 'error'
  | 'cached';

export interface AIProviderMetadata {
  id: AIProviderId;
  name: string;
  platformName: string;
  webUrl: string;
  freeTierSummary: string;
  defaultRole: AIProviderRole;
  roleLabel: string;
  strengths: string;
  defaultModel: string;
  envKeyName: string;
}

export interface AIProviderServerStatus {
  id: AIProviderId;
  configured: boolean;
  model: string;
  webUrl: string;
  freeTierMode: string;
}

export interface AIHubStatusResponse {
  providers: AIProviderServerStatus[];
  anyConfigured: boolean;
  checkedAt: number;
}

export interface NormalizedAIScene {
  title: string;
  visualDescription: string;
  generatorType: string;
  duration: number;
  overlayText?: string;
  transitionOut?: string;
  colorGrade?: string;
  camera?: string;
  speed?: number;
}

export interface NormalizedAIAudioCue {
  name?: string;
  genre?: string;
  synthType?: string;
  tempo?: number;
  vibe?: string;
  startTime?: number;
  duration?: number;
}

export interface NormalizedAIStoryboard {
  title?: string;
  mood?: string;
  hookLine?: string;
  continuityNotes?: string[];
  characterNotes?: string[];
  audioTrack?: NormalizedAIAudioCue;
  audioCues?: NormalizedAIAudioCue[];
  scenes?: NormalizedAIScene[];
}

export interface AIProviderResult {
  providerId: AIProviderId;
  status: AIProviderRunStatus;
  source: 'server_api' | 'free_web_paste' | 'cache';
  role: AIProviderRole;
  model?: string;
  latencyMs?: number;
  message?: string;
  rawText?: string;
  storyboard?: NormalizedAIStoryboard;
}

export interface AIHubRunRequest {
  prompt: string;
  duration: number;
  style: string;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:5' | '21:9';
  providers: AIProviderId[];
  mode: AIOrchestrationMode;
}

export interface AIHubRunResponse {
  requestId: string;
  mode: AIOrchestrationMode;
  durationMs: number;
  winnerProviderId?: AIProviderId;
  results: AIProviderResult[];
}
