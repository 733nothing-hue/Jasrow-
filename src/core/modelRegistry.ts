import {
  ModelAdapter,
  ModelDefinition,
  InferenceRequest,
  InferenceResponse,
} from '../types/jarsow';

/**
 * Adapter for the client-side mathematical Canvas procedural animation engine.
 * EXPLICITLY labeled as non-neural preview engine.
 */
export class ProceduralCanvasAdapter implements ModelAdapter {
  public readonly definition: ModelDefinition = {
    id: 'jarsow-procedural-preview-v1',
    name: 'JARSOW Procedural Canvas Engine',
    version: '1.0.0-demo',
    capability: 'animation_2d',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
    status: 'development_preview',
    description:
      'Mathematical 2D Canvas procedural animation engine. Runs in-browser without GPU requirements. Does NOT run deep learning weights.',
    defaultParameters: {
      particles: 400,
      complexity: 'medium',
    },
  };

  async healthCheck(): Promise<{ isHealthy: boolean; message: string }> {
    return {
      isHealthy: true,
      message: 'Browser procedural canvas rendering pipeline is operational.',
    };
  }

  async execute(
    request: InferenceRequest,
    onProgress?: (percent: number, step: string) => void
  ): Promise<InferenceResponse> {
    const startTime = Date.now();
    onProgress?.(30, 'Calculating mathematical scene geometry');
    await new Promise((r) => setTimeout(r, 80));

    onProgress?.(80, 'Synthesizing procedural keyframes');
    await new Promise((r) => setTimeout(r, 80));

    onProgress?.(100, 'Render complete');

    return {
      jobId: request.jobId,
      modelId: this.definition.id,
      success: true,
      isRealNeuralInference: false,
      artifacts: [
        {
          id: `artifact_${Date.now()}`,
          type: 'video_clip',
          url: 'canvas://local-procedural',
          metadata: {
            seed: request.seed,
            promptPreserved: request.prompt,
            generator: 'procedural_canvas',
          },
        },
      ],
      telemetry: {
        inferenceTimeMs: Date.now() - startTime,
        stepsCompleted: 2,
      },
    };
  }
}

/**
 * Adapter for Self-Hosted GPU Worker Endpoints (e.g., ComfyUI / vLLM / custom PyTorch worker).
 * Will only report healthy if a real worker responds at the configured endpoint.
 */
export class SelfHostedHttpWorkerAdapter implements ModelAdapter {
  public readonly definition: ModelDefinition;

  constructor(definition: ModelDefinition) {
    this.definition = {
      ...definition,
      backendType: 'self_hosted_http',
      isRealNeuralInference: true,
    };
  }

  async healthCheck(): Promise<{ isHealthy: boolean; message: string }> {
    if (!this.definition.endpointUrl) {
      return {
        isHealthy: false,
        message: 'No worker endpoint URL configured. Self-hosted GPU cluster is not connected.',
      };
    }

    try {
      const res = await fetch(`${this.definition.endpointUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        return { isHealthy: true, message: 'Self-hosted inference worker online and reachable.' };
      }
      return { isHealthy: false, message: `Worker returned HTTP ${res.status}.` };
    } catch (err: any) {
      return {
        isHealthy: false,
        message: `Worker unreachable at ${this.definition.endpointUrl}: ${err.message || 'connection failed'}.`,
      };
    }
  }

  async execute(
    request: InferenceRequest,
    onProgress?: (percent: number, step: string) => void
  ): Promise<InferenceResponse> {
    if (!this.definition.endpointUrl) {
      throw new Error(
        `Cannot execute neural inference: Model "${this.definition.name}" requires a self-hosted GPU worker endpoint, but none is configured.`
      );
    }

    const startTime = Date.now();
    onProgress?.(10, 'Submitting prompt to self-hosted GPU inference queue');

    try {
      const res = await fetch(`${this.definition.endpointUrl}/v1/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Worker execution failed with status ${res.status}: ${errorText}`);
      }

      const json = await res.json();
      return {
        jobId: request.jobId,
        modelId: this.definition.id,
        success: true,
        isRealNeuralInference: true,
        artifacts: json.artifacts || [],
        telemetry: {
          inferenceTimeMs: Date.now() - startTime,
          workerId: json.workerId,
          vramUsedMb: json.vramUsedMb,
          stepsCompleted: json.stepsCompleted || 30,
        },
      };
    } catch (err: any) {
      return {
        jobId: request.jobId,
        modelId: this.definition.id,
        success: false,
        isRealNeuralInference: true,
        artifacts: [],
        telemetry: {
          inferenceTimeMs: Date.now() - startTime,
          stepsCompleted: 0,
        },
        error: err.message || 'Inference execution failed',
      };
    }
  }
}

/**
 * Central Model Registry Singleton
 */
export class ModelRegistry {
  private static instance: ModelRegistry;
  private adapters: Map<string, ModelAdapter> = new Map();

  private constructor() {
    // Register the default procedural canvas fallback adapter
    this.registerAdapter(new ProceduralCanvasAdapter());
  }

  public static getInstance(): ModelRegistry {
    if (!ModelRegistry.instance) {
      ModelRegistry.instance = new ModelRegistry();
    }
    return ModelRegistry.instance;
  }

  public registerAdapter(adapter: ModelAdapter): void {
    this.adapters.set(adapter.definition.id, adapter);
  }

  public getAdapter(modelId: string): ModelAdapter | undefined {
    return this.adapters.get(modelId);
  }

  public listModels(): ModelDefinition[] {
    return Array.from(this.adapters.values()).map((a) => a.definition);
  }

  public getSystemStatus(): {
    totalModelsRegistered: number;
    hasActiveRealWorker: boolean;
    models: ModelDefinition[];
  } {
    const models = this.listModels();
    const hasActiveRealWorker = models.some(
      (m) => m.isRealNeuralInference && m.status === 'online'
    );
    return {
      totalModelsRegistered: models.length,
      hasActiveRealWorker,
      models,
    };
  }
}

export const modelRegistry = ModelRegistry.getInstance();
