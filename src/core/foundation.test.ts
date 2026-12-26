import test from 'node:test';
import assert from 'node:assert/strict';
import { jobManager } from './jobManager';
import { modelRegistry, ProceduralCanvasAdapter, SelfHostedHttpWorkerAdapter } from './modelRegistry';
import { projectManager } from './projectManager';
import {
  mapStyleAndPromptToGenerator,
  buildAnimeTrailerStoryboard,
  createShreeKrishnaTrailerRequest,
  generateProjectFromPrompt,
} from '../engine/promptDirector';

test('Different prompts are preserved with high fidelity in generation jobs', () => {
  const promptA = 'Shonen samurai clashing swords at sunset on a bamboo hill';
  const promptB = 'Cybernetic detective interrogating android in dark rain';

  const jobA = jobManager.createJob({
    projectId: 'proj_test_1',
    title: 'Samurai Scene',
    prompt: promptA,
    styleTarget: 'anime_manga',
    modelId: 'jarsow-procedural-preview-v1',
    modelName: 'JARSOW Procedural Canvas Engine',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
  });

  const jobB = jobManager.createJob({
    projectId: 'proj_test_1',
    title: 'Detective Scene',
    prompt: promptB,
    styleTarget: 'cyberpunk_neon',
    modelId: 'jarsow-procedural-preview-v1',
    modelName: 'JARSOW Procedural Canvas Engine',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
  });

  // Verify unique job IDs and unaltered prompts
  assert.notEqual(jobA.id, jobB.id);
  assert.equal(jobA.prompt, promptA);
  assert.equal(jobB.prompt, promptB);
  assert.equal(jobA.styleTarget, 'anime_manga');
  assert.equal(jobB.styleTarget, 'cyberpunk_neon');
});

test('Different generation requests do not share fixed output', () => {
  // Test mapStyleAndPromptToGenerator
  const animeGen = mapStyleAndPromptToGenerator('anime_manga', 'Cherry blossom battle with swords', 0);
  const mountainGen = mapStyleAndPromptToGenerator('cinematic_photoreal', 'Snow-covered mountain peaks at sunrise', 0);
  const oceanGen = mapStyleAndPromptToGenerator('cinematic_photoreal', 'Calm sea waves at golden hour', 0);
  const origamiGen = mapStyleAndPromptToGenerator('minimal_motion', 'Paper bird folding demonstration', 0);

  assert.equal(animeGen, 'anime_action');
  assert.equal(mountainGen, 'landscape_3d');
  assert.equal(oceanGen, 'ocean_sunset');
  assert.equal(origamiGen, 'origami_unfold');

  // Verify that acts vary even within the same prompt to prevent repeated identical scenes
  const act1 = mapStyleAndPromptToGenerator('anime_manga', 'A story of two warriors', 0);
  const act2 = mapStyleAndPromptToGenerator('anime_manga', 'A story of two warriors', 1);
  assert.notEqual(act1, act2);
});

test('Generation job state machine executes valid transitions', () => {
  const job = jobManager.createJob({
    projectId: 'proj_state_test',
    title: 'Job State Test',
    prompt: 'A dragon soaring over clouds',
    styleTarget: 'cinematic_photoreal',
    modelId: 'jarsow-procedural-preview-v1',
    modelName: 'JARSOW Procedural Canvas Engine',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
  });

  assert.equal(job.status, 'queued');

  // Valid: queued -> validating
  const validating = jobManager.transitionStatus(job.id, 'validating', {
    progress: 15,
    step: 'Validating screenplay parameters',
  });
  assert.equal(validating.status, 'validating');
  assert.equal(validating.progress, 15);

  // Valid: validating -> processing
  const processing = jobManager.transitionStatus(job.id, 'processing', {
    progress: 50,
    step: 'Generating keyframe meshes',
  });
  assert.equal(processing.status, 'processing');
  assert.equal(processing.progress, 50);

  // Valid: processing -> completed
  const completed = jobManager.transitionStatus(job.id, 'completed', {
    artifacts: [{ id: 'art_1', type: 'video_clip', url: 'test://output' }],
  });
  assert.equal(completed.status, 'completed');
  assert.equal(completed.progress, 100);
  assert.equal(completed.artifacts.length, 1);
});

test('Generation job state machine rejects illegal transitions', () => {
  const job = jobManager.createJob({
    projectId: 'proj_illegal_test',
    title: 'Illegal Transition Test',
    prompt: 'Floating islands in the sky',
    styleTarget: 'anime_manga',
    modelId: 'jarsow-procedural-preview-v1',
    modelName: 'JARSOW Procedural Canvas Engine',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
  });

  // Attempting to skip straight from queued to completed is illegal
  assert.throws(
    () => {
      jobManager.transitionStatus(job.id, 'completed');
    },
    /Invalid status transition/
  );
});

test('Generation job handles errors and logs appropriately', () => {
  const job = jobManager.createJob({
    projectId: 'proj_error_test',
    title: 'Error Handling Test',
    prompt: 'Heavy storm simulation',
    styleTarget: 'cinematic_photoreal',
    modelId: 'jarsow-procedural-preview-v1',
    modelName: 'JARSOW Procedural Canvas Engine',
    backendType: 'procedural_canvas',
    isRealNeuralInference: false,
  });

  jobManager.transitionStatus(job.id, 'validating');

  const failedJob = jobManager.transitionStatus(job.id, 'failed', {
    error: {
      code: 'WORKER_OUT_OF_MEMORY',
      message: 'Target resolution requires 24GB VRAM; worker has 16GB.',
    },
    logMessage: 'Inference aborted due to hardware VRAM budget constraint.',
  });

  assert.equal(failedJob.status, 'failed');
  assert.equal(failedJob.error?.code, 'WORKER_OUT_OF_MEMORY');
  assert.ok(failedJob.logs.some((l) => l.level === 'error'));
});

test('Model registry distinguishes real neural inference from procedural demo', async () => {
  const proceduralAdapter = new ProceduralCanvasAdapter();
  assert.equal(proceduralAdapter.definition.isRealNeuralInference, false);
  assert.equal(proceduralAdapter.definition.backendType, 'procedural_canvas');

  const proceduralHealth = await proceduralAdapter.healthCheck();
  assert.equal(proceduralHealth.isHealthy, true);

  const realWorkerAdapter = new SelfHostedHttpWorkerAdapter({
    id: 'jarsow-sd-anim-v1',
    name: 'JARSOW AnimateDiff Self-Hosted Worker',
    version: '1.0.0',
    capability: 'animation_2d',
    backendType: 'self_hosted_http',
    isRealNeuralInference: true,
    status: 'offline',
    description: 'Self-hosted ComfyUI worker cluster running anime diffusion weights.',
    defaultParameters: { steps: 25, cfg: 7.5 },
  });

  assert.equal(realWorkerAdapter.definition.isRealNeuralInference, true);
  // Without endpointUrl, health check correctly reports unconfigured worker
  const workerHealth = await realWorkerAdapter.healthCheck();
  assert.equal(workerHealth.isHealthy, false);
  assert.match(workerHealth.message, /not connected/i);
});

test('Project and scene data persistence preserves hierarchical screenplay and character sheets', () => {
  const pm = projectManager;
  const project = pm.createDefaultProject();

  assert.ok(project.id);
  assert.equal(project.vision.format, 'episode_15m');
  assert.equal(project.characters.length, 1);
  assert.equal(project.episodes[0].scenes[0].shots[0].cameraMovement, 'pan_right');

  // Add character
  const newChar = pm.addCharacter({
    name: 'Kira',
    archetype: 'Antagonist',
    description: 'Rival animator wielding shadow pigments.',
    visualIdentityPrompt: 'Sharp silver hair, dark kimono with silver embroidery, piercing amber eyes',
    seed: 88102,
  });

  assert.ok(newChar.id);
  const updated = pm.getCurrentProject();
  assert.equal(updated.characters.length, 2);

  // Test full JSON serialization backup and restore
  const backupJson = pm.exportProjectBackup();
  assert.ok(backupJson.includes('Kira'));
  assert.ok(backupJson.includes('visualIdentityPrompt'));

  const restored = pm.importProjectBackup(backupJson);
  assert.equal(restored.characters.length, 2);
  assert.equal(restored.name, project.name);
});

test('Shree Krishna 60s anime trailer generates dynamic 5-movement beats summing to 60 seconds', async () => {
  const req = createShreeKrishnaTrailerRequest('16:9');
  assert.equal(req.duration, 60);
  assert.equal(req.style, 'anime_manga');

  const storyboard = buildAnimeTrailerStoryboard(req.prompt, req.duration, req.style);
  assert.equal(storyboard.scenes.length, 12);

  const totalSceneDuration = storyboard.scenes.reduce((sum, s) => sum + s.duration, 0);
  assert.ok(Math.abs(totalSceneDuration - 60) < 0.05, `Expected ~60s, got ${totalSceneDuration}`);

  // Trailer beats should have varied durations (fast sakuga climax vs longer title finale)
  const durations = storyboard.scenes.map((s) => s.duration);
  assert.ok(Math.max(...durations) > Math.min(...durations) * 1.5);

  // Uses dedicated Krishna anime generators and multi-movement Bansuri audio
  const generators = new Set(storyboard.scenes.map((s) => s.generatorType));
  assert.ok(generators.has('anime_krishna_vrindavan'));
  assert.ok(generators.has('anime_krishna_chakra'));
  assert.ok(generators.has('anime_krishna_vishwaroopa'));

  const project = await generateProjectFromPrompt(req);
  assert.equal(project.duration, 60);
  assert.equal(project.videoClips.length, 12);
  assert.ok(project.audioClips.some((a) => a.synthType === 'krishna_bansuri'));
  assert.ok(project.audioClips.some((a) => a.synthType === 'epic_drums'));
  assert.ok(project.effectClips.length >= 2);
});
