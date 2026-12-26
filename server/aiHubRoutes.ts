import { GoogleGenAI } from '@google/genai';
import type {
  AIHubRunResponse,
  AIHubStatusResponse,
  AIOrchestrationMode,
  AIProviderId,
  AIProviderResult,
  AIProviderRole,
} from '../src/types/aiHub';
import {
  AI_PROVIDERS,
  buildSystemPromptForRole,
  getRoleForProvider,
  isValidOrchestrationMode,
  parseProviderOutput,
  sanitizeProviderList,
} from '../src/core/aiHub';

const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const PROVIDER_TIMEOUT_MS = 25_000;

const STORYBOARD_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    mood: { type: 'string' },
    hookLine: { type: 'string' },
    continuityNotes: {
      type: 'array',
      items: { type: 'string' },
    },
    audioTrack: {
      type: 'object',
      properties: {
        synthType: { type: 'string' },
        tempo: { type: 'number' },
        vibe: { type: 'string' },
      },
      required: ['synthType'],
    },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          visualDescription: { type: 'string' },
          generatorType: { type: 'string' },
          duration: { type: 'number' },
          overlayText: { type: 'string' },
          transitionOut: { type: 'string' },
          colorGrade: { type: 'string' },
          speed: { type: 'number' },
        },
        required: ['title', 'visualDescription', 'generatorType', 'duration'],
      },
    },
  },
  required: ['title', 'scenes'],
};

function sanitizeErrorMessage(err: unknown): { code: 'timeout' | 'rate_limited' | 'error'; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Request failed');
  const lower = raw.toLowerCase();
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return { code: 'timeout', message: 'Request timed out. Use the free web companion or retry.' };
  }
  if (lower.includes('429') || lower.includes('rate') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return { code: 'rate_limited', message: 'Free-tier quota or rate limit reached. Try cached result or free web companion.' };
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return { code: 'error', message: 'Server credentials could not be verified. Check Settings > Secrets.' };
  }
  return { code: 'error', message: 'Upstream provider request failed. Try another plugin or free web companion.' };
}

function getEnvTrimmed(name: string): string {
  const val = process.env[name];
  if (!val) return '';
  const trimmed = val.trim();
  if (trimmed === 'MY_GEMINI_API_KEY' || trimmed === 'MY_OPENAI_API_KEY' || trimmed === 'MY_ANTHROPIC_API_KEY') {
    return '';
  }
  return trimmed;
}

export function getAIHubStatus(): AIHubStatusResponse {
  const geminiConfigured = Boolean(getEnvTrimmed('GEMINI_API_KEY'));
  const openaiConfigured = Boolean(getEnvTrimmed('OPENAI_API_KEY'));
  const anthropicConfigured = Boolean(getEnvTrimmed('ANTHROPIC_API_KEY'));

  const providers = [
    {
      id: 'gemini' as const,
      configured: geminiConfigured,
      model: AI_PROVIDERS.gemini.defaultModel,
      webUrl: AI_PROVIDERS.gemini.webUrl,
      freeTierMode: geminiConfigured ? 'Server API + Free Web Bridge' : 'Free Web Bridge Ready',
    },
    {
      id: 'chatgpt' as const,
      configured: openaiConfigured,
      model: getEnvTrimmed('OPENAI_MODEL') || AI_PROVIDERS.chatgpt.defaultModel,
      webUrl: AI_PROVIDERS.chatgpt.webUrl,
      freeTierMode: openaiConfigured ? 'Server API + Free Web Bridge' : 'Free Web Bridge Ready',
    },
    {
      id: 'claude' as const,
      configured: anthropicConfigured,
      model: getEnvTrimmed('ANTHROPIC_MODEL') || AI_PROVIDERS.claude.defaultModel,
      webUrl: AI_PROVIDERS.claude.webUrl,
      freeTierMode: anthropicConfigured ? 'Server API + Free Web Bridge' : 'Free Web Bridge Ready',
    },
  ];

  return {
    providers,
    anyConfigured: geminiConfigured || openaiConfigured || anthropicConfigured,
    checkedAt: Date.now(),
  };
}

let cachedGeminiClient: { key: string; client: GoogleGenAI } | null = null;

function getGeminiClient(apiKey: string): GoogleGenAI {
  if (!cachedGeminiClient || cachedGeminiClient.key !== apiKey) {
    cachedGeminiClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedGeminiClient.client;
}

async function runGeminiProvider(
  prompt: string,
  duration: number,
  style: string,
  aspectRatio: string,
  role: AIProviderRole
): Promise<AIProviderResult> {
  const apiKey = getEnvTrimmed('GEMINI_API_KEY');
  const model = AI_PROVIDERS.gemini.defaultModel;
  if (!apiKey) {
    return {
      providerId: 'gemini',
      status: 'not_configured',
      source: 'server_api',
      role,
      model,
      message: 'Server Gemini key not configured. Use the free web companion bridge or set GEMINI_API_KEY.',
    };
  }

  const startedAt = Date.now();
  const sceneCount = Math.max(1, Math.min(16, Math.round(duration / 6)));
  const systemInstruction = buildSystemPromptForRole(role, duration, style, sceneCount);

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const ai = getGeminiClient(apiKey);
    const interactionPromise = ai.interactions.create({
      model,
      input: `Video Brief: ${prompt}\nStyle: ${style}\nTarget Duration: ${duration}s\nAspect Ratio: ${aspectRatio}`,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: STORYBOARD_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error('Gemini request timeout after 25s')),
        PROVIDER_TIMEOUT_MS
      );
    });

    interactionPromise.catch(() => {
      // Suppress unhandled rejection if timeoutPromise settles first
    });

    const interaction = await Promise.race([interactionPromise, timeoutPromise]);

    const rawText = interaction.output_text?.trim() || '';
    const storyboard = parseProviderOutput(rawText, duration);
    if (!storyboard) {
      return {
        providerId: 'gemini',
        status: 'error',
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        rawText,
        message: 'Gemini returned an unexpected format.',
      };
    }

    return {
      providerId: 'gemini',
      status: 'success',
      source: 'server_api',
      role,
      model,
      latencyMs: Date.now() - startedAt,
      rawText,
      storyboard,
      message: `Directed ${storyboard.scenes?.length || 0} scene(s) via ${model}.`,
    };
  } catch (err) {
    const info = sanitizeErrorMessage(err);
    return {
      providerId: 'gemini',
      status: info.code,
      source: 'server_api',
      role,
      model,
      latencyMs: Date.now() - startedAt,
      message: info.message,
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function runOpenAIProvider(
  prompt: string,
  duration: number,
  style: string,
  aspectRatio: string,
  role: AIProviderRole
): Promise<AIProviderResult> {
  const apiKey = getEnvTrimmed('OPENAI_API_KEY');
  const model = getEnvTrimmed('OPENAI_MODEL') || AI_PROVIDERS.chatgpt.defaultModel;
  if (!apiKey) {
    return {
      providerId: 'chatgpt',
      status: 'not_configured',
      source: 'server_api',
      role,
      model,
      message: 'No OPENAI_API_KEY on server. Switch to Free Web Bridge to plug in free ChatGPT chat.',
    };
  }

  const startedAt = Date.now();
  const sceneCount = Math.max(1, Math.min(16, Math.round(duration / 6)));
  const systemPrompt = buildSystemPromptForRole(role, duration, style, sceneCount);

  try {
    const response = await fetch(OPENAI_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Video Brief: ${prompt}\nStyle: ${style}\nTarget Duration: ${duration}s\nAspect Ratio: ${aspectRatio}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (response.status === 429) {
      return {
        providerId: 'chatgpt',
        status: 'rate_limited',
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        message: 'ChatGPT rate limit reached. Try the free web companion bridge.',
      };
    }

    if (!response.ok) {
      const info = sanitizeErrorMessage(new Error(`HTTP ${response.status}`));
      return {
        providerId: 'chatgpt',
        status: info.code,
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        message: `ChatGPT upstream returned HTTP ${response.status}.`,
      };
    }

    const payload: any = await response.json();
    const rawText = payload?.choices?.[0]?.message?.content?.trim() || '';
    const storyboard = parseProviderOutput(rawText, duration);

    if (!storyboard) {
      return {
        providerId: 'chatgpt',
        status: 'error',
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        rawText,
        message: 'ChatGPT returned an unexpected format.',
      };
    }

    return {
      providerId: 'chatgpt',
      status: 'success',
      source: 'server_api',
      role,
      model,
      latencyMs: Date.now() - startedAt,
      rawText,
      storyboard,
      message: `Wrote ${storyboard.scenes?.length || 0} scene(s) & hooks via ${model}.`,
    };
  } catch (err) {
    const info = sanitizeErrorMessage(err);
    return {
      providerId: 'chatgpt',
      status: info.code,
      source: 'server_api',
      role,
      model,
      latencyMs: Date.now() - startedAt,
      message: info.message,
    };
  }
}

async function runClaudeProvider(
  prompt: string,
  duration: number,
  style: string,
  aspectRatio: string,
  role: AIProviderRole
): Promise<AIProviderResult> {
  const apiKey = getEnvTrimmed('ANTHROPIC_API_KEY');
  const model = getEnvTrimmed('ANTHROPIC_MODEL') || AI_PROVIDERS.claude.defaultModel;
  if (!apiKey) {
    return {
      providerId: 'claude',
      status: 'not_configured',
      source: 'server_api',
      role,
      model,
      message: 'No ANTHROPIC_API_KEY on server. Switch to Free Web Bridge to plug in free Claude chat.',
    };
  }

  const startedAt = Date.now();
  const sceneCount = Math.max(1, Math.min(16, Math.round(duration / 6)));
  const systemPrompt = buildSystemPromptForRole(role, duration, style, sceneCount);

  try {
    const response = await fetch(ANTHROPIC_MESSAGES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: `Video Brief: ${prompt}\nStyle: ${style}\nTarget Duration: ${duration}s\nAspect Ratio: ${aspectRatio}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    if (response.status === 429) {
      return {
        providerId: 'claude',
        status: 'rate_limited',
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        message: 'Claude rate limit reached. Try the free web companion bridge.',
      };
    }

    if (!response.ok) {
      const info = sanitizeErrorMessage(new Error(`HTTP ${response.status}`));
      return {
        providerId: 'claude',
        status: info.code,
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        message: `Claude upstream returned HTTP ${response.status}.`,
      };
    }

    const payload: any = await response.json();
    const rawText = Array.isArray(payload?.content)
      ? payload.content
          .filter((b: any) => b && b.type === 'text' && typeof b.text === 'string')
          .map((b: any) => b.text)
          .join('\n')
          .trim()
      : '';
    const storyboard = parseProviderOutput(rawText, duration);

    if (!storyboard) {
      return {
        providerId: 'claude',
        status: 'error',
        source: 'server_api',
        role,
        model,
        latencyMs: Date.now() - startedAt,
        rawText,
        message: 'Claude returned an unexpected format.',
      };
    }

    return {
      providerId: 'claude',
      status: 'success',
      source: 'server_api',
      role,
      model,
      latencyMs: Date.now() - startedAt,
      rawText,
      storyboard,
      message: `Refined ${storyboard.scenes?.length || 0} scene(s) & continuity via ${model}.`,
    };
  } catch (err) {
    const info = sanitizeErrorMessage(err);
    return {
      providerId: 'claude',
      status: info.code,
      source: 'server_api',
      role,
      model,
      latencyMs: Date.now() - startedAt,
      message: info.message,
    };
  }
}

function dispatchSingleProvider(
  providerId: AIProviderId,
  prompt: string,
  duration: number,
  style: string,
  aspectRatio: string,
  mode: AIOrchestrationMode
): Promise<AIProviderResult> {
  const role = getRoleForProvider(providerId, mode);
  switch (providerId) {
    case 'gemini':
      return runGeminiProvider(prompt, duration, style, aspectRatio, role);
    case 'chatgpt':
      return runOpenAIProvider(prompt, duration, style, aspectRatio, role);
    case 'claude':
      return runClaudeProvider(prompt, duration, style, aspectRatio, role);
  }
}

export async function runMultiAIHub(rawBody: any): Promise<{ ok: true; data: AIHubRunResponse } | { ok: false; status: number; error: string }> {
  const prompt = typeof rawBody?.prompt === 'string' ? rawBody.prompt.trim() : '';
  if (!prompt || prompt.length < 3) {
    return { ok: false, status: 400, error: 'Prompt must be at least 3 characters long.' };
  }
  if (prompt.length > 4000) {
    return { ok: false, status: 400, error: 'Prompt must be 4000 characters or fewer.' };
  }

  const parsedDuration = Number(rawBody?.duration);
  const duration = Number.isFinite(parsedDuration)
    ? Math.max(5, Math.min(900, Math.round(parsedDuration)))
    : 15;

  const style = typeof rawBody?.style === 'string' && rawBody.style.trim() ? rawBody.style.trim().slice(0, 48) : 'anime_manga';
  const allowedRatios = new Set(['16:9', '9:16', '1:1', '4:5', '21:9']);
  const aspectRatio = typeof rawBody?.aspectRatio === 'string' && allowedRatios.has(rawBody.aspectRatio)
    ? rawBody.aspectRatio
    : '16:9';

  const providers = sanitizeProviderList(rawBody?.providers);
  const mode: AIOrchestrationMode = isValidOrchestrationMode(rawBody?.mode)
    ? rawBody.mode
    : 'parallel_roles';

  const startedAt = Date.now();
  const tasks = providers.map((id) =>
    dispatchSingleProvider(id, prompt, duration, style, aspectRatio, mode)
  );

  // Run all selected AI plugins simultaneously for maximum speed and efficiency
  const settled = await Promise.allSettled(tasks);
  const results: AIProviderResult[] = settled.map((entry, idx) => {
    const providerId = providers[idx];
    if (entry.status === 'fulfilled') return entry.value;
    const info = sanitizeErrorMessage(entry.reason);
    return {
      providerId,
      status: info.code,
      source: 'server_api',
      role: getRoleForProvider(providerId, mode),
      message: info.message,
    };
  });

  // For fastest_first mode, pick the lowest-latency successful provider
  const successful = results
    .filter((r) => r.status === 'success')
    .sort((a, b) => (a.latencyMs ?? Number.MAX_SAFE_INTEGER) - (b.latencyMs ?? Number.MAX_SAFE_INTEGER));

  const winnerProviderId = successful[0]?.providerId;

  return {
    ok: true,
    data: {
      requestId: `hub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      mode,
      durationMs: Date.now() - startedAt,
      winnerProviderId,
      results,
    },
  };
}

/**
 * Legacy-compatible single-call Gemini director endpoint upgraded to Interactions API (`gemini-helium`).
 */
export async function runSingleGeminiDirector(rawBody: any) {
  const prompt = typeof rawBody?.prompt === 'string' ? rawBody.prompt.trim() : '';
  const parsedDuration = Number(rawBody?.duration);
  const duration = Number.isFinite(parsedDuration) ? Math.max(5, Math.min(900, Math.round(parsedDuration))) : 15;
  const style = typeof rawBody?.style === 'string' && rawBody.style.trim() ? rawBody.style.trim().slice(0, 48) : 'anime_manga';

  if (!getEnvTrimmed('GEMINI_API_KEY')) {
    return {
      fallback: true,
      message: 'GEMINI_API_KEY not configured. Running offline generator engine.',
    };
  }

  const res = await runGeminiProvider(prompt, duration, style, '16:9', 'general_director');
  if (res.status === 'success' && res.storyboard) {
    return {
      success: true,
      model: res.model,
      storyboard: res.storyboard,
    };
  }
  return {
    fallback: true,
    message: res.message || 'Server-side AI director fallback triggered',
  };
}
