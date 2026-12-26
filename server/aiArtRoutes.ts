import {
  AIArtGenerateResult,
  AIArtModelInfo,
  AIArtModelsResponse,
  buildAIArtPrompt,
  buildPollinationsImageUrl,
  computeAspectDimensions,
  DEFAULT_HORDE_ANIME_MODELS,
  filterSafeHordeModels,
  getAIArtStylePreset,
  isValidHordeJobId,
  validateArtGenerateRequest,
  validateSafeImageHost,
} from '../src/core/aiArtEngine';

const HORDE_API_BASE = 'https://aihorde.net/api/v2';
const HORDE_ANON_KEY = '0000000000';
const CLIENT_AGENT = 'JARSOW-Animation-Studio:1.0:free-community';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const POLLINATIONS_TIMEOUT_MS = 45_000;
const HORDE_TIMEOUT_MS = 18_000;

let cachedHordeModels: { models: AIArtModelInfo[]; fetchedAt: number } | null = null;
let lastPollinationsRequestAt = 0;
const POLLINATIONS_MIN_GAP_MS = 3_000;

function fallbackModels(): AIArtModelInfo[] {
  return DEFAULT_HORDE_ANIME_MODELS.map((name) => ({
    name,
    count: 1,
    eta: 20,
    queued: 0,
    recommended: true,
  }));
}

async function fetchLiveHordeModels(): Promise<{ models: AIArtModelInfo[]; available: boolean }> {
  const now = Date.now();
  if (cachedHordeModels && now - cachedHordeModels.fetchedAt < 60_000) {
    return { models: cachedHordeModels.models, available: true };
  }

  try {
    const res = await fetch(`${HORDE_API_BASE}/status/models?type=image`, {
      headers: {
        'Client-Agent': CLIENT_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { models: cachedHordeModels?.models || fallbackModels(), available: false };
    }
    const raw = (await res.json()) as Array<{
      name?: string;
      count?: number;
      eta?: number;
      queued?: number;
      type?: string;
    }>;
    const filtered = Array.isArray(raw) ? filterSafeHordeModels(raw) : [];
    const models = filtered.length > 0 ? filtered : fallbackModels();
    cachedHordeModels = { models, fetchedAt: now };
    return { models, available: true };
  } catch {
    return { models: cachedHordeModels?.models || fallbackModels(), available: false };
  }
}

export async function getBuiltInAIArtModels(): Promise<AIArtModelsResponse> {
  const horde = await fetchLiveHordeModels();
  return {
    checkedAt: Date.now(),
    engines: [
      {
        id: 'pollinations',
        name: 'Instant Free (Pollinations)',
        description: 'Fast no-key AI image generator (best for quick concept frames).',
        available: true,
        rateNote: 'No API key · ~1 frame per 45s shared IP limit',
      },
      {
        id: 'aihorde',
        name: 'Anime GPU Cluster (AI Horde)',
        description: 'Free non-profit crowdsourced Stable Diffusion anime models.',
        available: horde.available,
        rateNote: 'No API key · Anonymous SFW queue (10–60s typical)',
      },
    ],
    hordeModels: horde.models,
  };
}

async function fetchImageAsDataUrl(url: string, timeoutMs: number): Promise<{ dataUrl: string; mimeType: string }> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': CLIENT_AGENT,
      Accept: 'image/*',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status === 429) {
    throw Object.assign(
      new Error('Free rate limit reached on Instant Free (~1 image every 45s). Wait briefly or switch to Anime GPU Cluster (AI Horde).'),
      { status: 429 }
    );
  }
  if (!res.ok) {
    throw Object.assign(
      new Error(`Image service returned HTTP ${res.status}. Try switching engine to Anime GPU Cluster.`),
      { status: res.status === 503 ? 503 : 502 }
    );
  }

  const rawType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
  if (!rawType.startsWith('image/')) {
    throw Object.assign(
      new Error('Upstream service did not return an image. Please retry or switch engine.'),
      { status: 502 }
    );
  }

  const arrayBuf = await res.arrayBuffer();
  if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_IMAGE_BYTES) {
    throw Object.assign(
      new Error('Generated image size was outside safe limits.'),
      { status: 502 }
    );
  }

  const b64 = Buffer.from(arrayBuf).toString('base64');
  return {
    dataUrl: `data:${rawType};base64,${b64}`,
    mimeType: rawType,
  };
}

export async function generateBuiltInAIArt(body: unknown): Promise<{ status: number; data: AIArtGenerateResult | { error: string } }> {
  const validated = validateArtGenerateRequest(body);
  if (!validated.ok) {
    return { status: 400, data: { error: validated.error } };
  }

  const fullPrompt = buildAIArtPrompt(
    validated.prompt,
    validated.styleId,
    validated.characterAnchor
  );
  const dims = computeAspectDimensions(validated.aspectRatio, validated.engine);

  if (validated.engine === 'pollinations') {
    const gap = Date.now() - lastPollinationsRequestAt;
    if (gap < POLLINATIONS_MIN_GAP_MS) {
      return {
        status: 429,
        data: {
          error: 'Please wait a few seconds between Instant Free generations, or switch to Anime GPU Cluster (AI Horde).',
        },
      };
    }
    lastPollinationsRequestAt = Date.now();
    const start = Date.now();
    const targetUrl = buildPollinationsImageUrl(fullPrompt, {
      width: dims.width,
      height: dims.height,
      seed: validated.seed,
    });

    try {
      const img = await fetchImageAsDataUrl(targetUrl, POLLINATIONS_TIMEOUT_MS);
      return {
        status: 200,
        data: {
          ok: true,
          engine: 'pollinations',
          status: 'done',
          dataUrl: img.dataUrl,
          mimeType: img.mimeType,
          width: dims.width,
          height: dims.height,
          seed: validated.seed,
          model: 'pollinations-classic-free',
          durationMs: Date.now() - start,
        },
      };
    } catch (err: any) {
      const status = Number(err?.status) || 502;
      return {
        status,
        data: {
          error: err?.message || 'Instant Free image generation failed. Try Anime GPU Cluster (AI Horde).',
        },
      };
    }
  }

  // AI Horde (Stable Horde) free anonymous crowdsourced SFW anime generation
  const preset = getAIArtStylePreset(validated.styleId);
  const live = await fetchLiveHordeModels();
  const preferredModel =
    validated.model && live.models.some((m) => m.name === validated.model)
      ? validated.model
      : live.models.some((m) => m.name === preset.recommendedHordeModel)
      ? preset.recommendedHordeModel
      : live.models[0]?.name || 'Flat-2D Animerge';

  const payload = {
    prompt: `${fullPrompt} ### lowres, blurry, bad anatomy, text, watermark, signature, logo, cropped, worst quality, low quality`,
    params: {
      sampler_name: 'k_euler_a',
      cfg_scale: 7,
      steps: 22,
      width: dims.width,
      height: dims.height,
      seed: String(validated.seed),
      n: 1,
    },
    models: [preferredModel],
    nsfw: false,
    censor_nsfw: true,
    r2: true,
    shared: false,
  };

  try {
    const res = await fetch(`${HORDE_API_BASE}/generate/async`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: HORDE_ANON_KEY,
        'Client-Agent': CLIENT_AGENT,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(HORDE_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        status: res.status === 429 ? 429 : 502,
        data: {
          error: `Anime GPU Cluster rejected request (HTTP ${res.status})${errText ? `: ${errText.slice(0, 140)}` : ''}.`,
        },
      };
    }

    const json = (await res.json()) as { id?: string; message?: string };
    if (!json.id || !isValidHordeJobId(json.id)) {
      return {
        status: 502,
        data: { error: json.message || 'Anime GPU Cluster did not return a valid job ID.' },
      };
    }

    return {
      status: 200,
      data: {
        ok: true,
        engine: 'aihorde',
        status: 'queued',
        jobId: json.id,
        width: dims.width,
        height: dims.height,
        seed: validated.seed,
        model: preferredModel,
        queuePosition: 1,
        waitTimeSec: live.models.find((m) => m.name === preferredModel)?.eta || 20,
      },
    };
  } catch (err: any) {
    return {
      status: 502,
      data: {
        error: err?.message || 'Could not reach AI Horde free GPU cluster. Try Instant Free mode.',
      },
    };
  }
}

export async function checkHordeArtJobStatus(jobId: string): Promise<{
  status: number;
  data: Record<string, unknown>;
}> {
  if (!isValidHordeJobId(jobId)) {
    return { status: 400, data: { error: 'Invalid generation job ID.' } };
  }

  try {
    const res = await fetch(`${HORDE_API_BASE}/generate/status/${encodeURIComponent(jobId)}`, {
      headers: {
        'Client-Agent': CLIENT_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (res.status === 404) {
      return { status: 404, data: { error: 'Generation job expired or was not found.' } };
    }
    if (!res.ok) {
      return { status: 502, data: { error: `Status check failed (HTTP ${res.status}).` } };
    }

    const json = (await res.json()) as {
      done?: boolean;
      faulted?: boolean;
      queue_position?: number;
      wait_time?: number;
      processing?: number;
      finished?: number;
      generations?: Array<{
        img?: string;
        model?: string;
        worker_name?: string;
        censored?: boolean;
        seed?: string;
      }>;
    };

    if (json.faulted) {
      return {
        status: 200,
        data: {
          ok: false,
          status: 'failed',
          error: 'Community GPU worker could not complete this frame. Retry or pick another anime model.',
        },
      };
    }

    if (!json.done) {
      return {
        status: 200,
        data: {
          ok: true,
          status: (json.processing || 0) > 0 ? 'processing' : 'queued',
          queuePosition: Math.max(0, Number(json.queue_position) || 0),
          waitTimeSec: Math.max(0, Math.round(Number(json.wait_time) || 0)),
        },
      };
    }

    const gen = json.generations?.[0];
    if (!gen?.img) {
      return {
        status: 200,
        data: {
          ok: false,
          status: 'failed',
          error: 'No image output was returned by the GPU worker.',
        },
      };
    }
    if (gen.censored) {
      return {
        status: 200,
        data: {
          ok: false,
          status: 'failed',
          error: 'Safety filter blocked this render. Adjust your prompt and try again.',
        },
      };
    }

    // AI Horde returns either an R2 HTTPS URL or raw base64 WebP string
    if (gen.img.startsWith('https://')) {
      if (!validateSafeImageHost(gen.img)) {
        return {
          status: 502,
          data: { ok: false, status: 'failed', error: 'Unexpected image output host.' },
        };
      }
      const fetched = await fetchImageAsDataUrl(gen.img, 20_000);
      return {
        status: 200,
        data: {
          ok: true,
          status: 'done',
          dataUrl: fetched.dataUrl,
          mimeType: fetched.mimeType,
          model: gen.model || 'aihorde',
          workerName: gen.worker_name || 'Community GPU Worker',
          seed: gen.seed ? Number(gen.seed) : undefined,
        },
      };
    }

    return {
      status: 200,
      data: {
        ok: true,
        status: 'done',
        dataUrl: `data:image/webp;base64,${gen.img}`,
        mimeType: 'image/webp',
        model: gen.model || 'aihorde',
        workerName: gen.worker_name || 'Community GPU Worker',
        seed: gen.seed ? Number(gen.seed) : undefined,
      },
    };
  } catch (err: any) {
    return {
      status: 502,
      data: { error: err?.message || 'Could not check Anime GPU Cluster status.' },
    };
  }
}

export async function cancelHordeArtJob(jobId: string): Promise<{ status: number; data: Record<string, unknown> }> {
  if (!isValidHordeJobId(jobId)) {
    return { status: 400, data: { error: 'Invalid generation job ID.' } };
  }
  try {
    await fetch(`${HORDE_API_BASE}/generate/status/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: {
        apikey: HORDE_ANON_KEY,
        'Client-Agent': CLIENT_AGENT,
      },
      signal: AbortSignal.timeout(8_000),
    });
    return { status: 200, data: { ok: true } };
  } catch {
    return { status: 200, data: { ok: true } };
  }
}
