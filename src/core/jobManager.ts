import {
  GenerationJob,
  JobStatus,
  JobLogEntry,
  JobArtifact,
  ModelBackendType,
} from '../types/jarsow';

export type JobSubscriber = (job: GenerationJob) => void;

/**
 * Valid state transition graph
 */
const VALID_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  queued: ['validating', 'cancelled', 'failed'],
  validating: ['processing', 'failed', 'cancelled'],
  processing: ['completed', 'failed', 'cancelled'],
  completed: [], // Terminal
  failed: [],    // Terminal
  cancelled: [], // Terminal
};

export class JobManager {
  private static instance: JobManager;
  private jobs: Map<string, GenerationJob> = new Map();
  private subscribers: Set<JobSubscriber> = new Set();

  private constructor() {}

  public static getInstance(): JobManager {
    if (!JobManager.instance) {
      JobManager.instance = new JobManager();
    }
    return JobManager.instance;
  }

  public createJob(params: {
    projectId: string;
    sceneId?: string;
    shotId?: string;
    title: string;
    prompt: string;
    styleTarget: string;
    modelId: string;
    modelName: string;
    backendType: ModelBackendType;
    isRealNeuralInference: boolean;
    inputParameters?: Record<string, any>;
  }): GenerationJob {
    if (!params.prompt || !params.prompt.trim()) {
      throw new Error('Cannot create generation job: Prompt cannot be empty.');
    }

    const now = Date.now();
    const jobId = `job_${now}_${Math.random().toString(36).substring(2, 7)}`;

    const newJob: GenerationJob = {
      id: jobId,
      projectId: params.projectId,
      sceneId: params.sceneId,
      shotId: params.shotId,
      title: params.title || 'Untitled Generation',
      prompt: params.prompt.trim(),
      styleTarget: params.styleTarget,
      status: 'queued',
      progress: 0,
      currentStep: 'Job queued in manager',
      createdAt: now,
      engineUsed: {
        modelId: params.modelId,
        modelName: params.modelName,
        backendType: params.backendType,
        isRealNeuralInference: params.isRealNeuralInference,
      },
      inputParameters: params.inputParameters || {},
      artifacts: [],
      logs: [
        {
          timestamp: now,
          level: 'info',
          message: `Job initialized for prompt: "${params.prompt.trim().slice(0, 60)}..."`,
          step: 'initialized',
        },
      ],
    };

    this.jobs.set(jobId, newJob);
    this.notifySubscribers(newJob);
    return { ...newJob };
  }

  public transitionStatus(
    jobId: string,
    newStatus: JobStatus,
    metadata?: {
      progress?: number;
      step?: string;
      error?: { code: string; message: string; stack?: string };
      artifacts?: JobArtifact[];
      logMessage?: string;
    }
  ): GenerationJob {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job not found: ${jobId}`);
    }

    const currentStatus = job.status;
    const allowed = VALID_TRANSITIONS[currentStatus];

    if (!allowed.includes(newStatus)) {
      throw new Error(
        `Invalid status transition: Cannot transition job ${jobId} from "${currentStatus}" to "${newStatus}". Allowed transitions are: [${allowed.join(', ')}]`
      );
    }

    const now = Date.now();
    job.status = newStatus;

    if (metadata?.progress !== undefined) {
      job.progress = Math.max(0, Math.min(100, metadata.progress));
    }
    if (metadata?.step) {
      job.currentStep = metadata.step;
    }

    if (newStatus === 'processing' && !job.startedAt) {
      job.startedAt = now;
    }
    if (newStatus === 'completed' || newStatus === 'failed' || newStatus === 'cancelled') {
      job.completedAt = now;
      if (newStatus === 'completed') {
        job.progress = 100;
        job.currentStep = 'Completed successfully';
      }
    }

    if (metadata?.error) {
      job.error = metadata.error;
      job.logs.push({
        timestamp: now,
        level: 'error',
        message: `Error [${metadata.error.code}]: ${metadata.error.message}`,
        step: metadata.step || job.currentStep,
      });
    }

    if (metadata?.artifacts && metadata.artifacts.length > 0) {
      job.artifacts.push(...metadata.artifacts);
    }

    if (metadata?.logMessage) {
      job.logs.push({
        timestamp: now,
        level: newStatus === 'failed' ? 'error' : 'info',
        message: metadata.logMessage,
        step: metadata.step || job.currentStep,
      });
    }

    this.notifySubscribers(job);
    return { ...job };
  }

  public cancelJob(jobId: string, reason: string = 'Cancelled by user'): GenerationJob {
    return this.transitionStatus(jobId, 'cancelled', {
      logMessage: `Job cancelled: ${reason}`,
      step: 'Cancelled',
    });
  }

  public getJob(jobId: string): GenerationJob | undefined {
    const job = this.jobs.get(jobId);
    return job ? { ...job } : undefined;
  }

  public listJobs(projectId?: string): GenerationJob[] {
    const all = Array.from(this.jobs.values()).map((j) => ({ ...j }));
    if (projectId) {
      return all.filter((j) => j.projectId === projectId);
    }
    return all.sort((a, b) => b.createdAt - a.createdAt);
  }

  public subscribe(subscriber: JobSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => this.subscribers.delete(subscriber);
  }

  private notifySubscribers(job: GenerationJob): void {
    const copy = { ...job };
    this.subscribers.forEach((fn) => {
      try {
        fn(copy);
      } catch (err) {
        console.error('Job subscriber error:', err);
      }
    });
  }
}

export const jobManager = JobManager.getInstance();
