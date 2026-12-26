import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Project, RESOLUTION_PRESETS } from './types/video';
import { Header } from './components/Header';
import { PreviewPlayer } from './components/PreviewPlayer';
import { Timeline } from './components/Timeline';
import { InspectorPanel } from './components/InspectorPanel';
import { AIPromptModal } from './components/AIPromptModal';
import { ExportModal } from './components/ExportModal';
import { MediaLibraryModal } from './components/MediaLibraryModal';
import { TransitionPickerModal } from './components/TransitionPickerModal';
import { JobQueueModal } from './components/JobQueueModal';
import { AIHubModal } from './components/AIHubModal';
import { FreeImageStudioModal } from './components/FreeImageStudioModal';
import { SakugaStudioModal } from './components/SakugaStudioModal';
import { CharacterStudioModal } from './components/CharacterStudioModal';
import { BackgroundVaultModal } from './components/BackgroundVaultModal';
import { EvolutionModal } from './components/EvolutionModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AUTOSAVE_INTERVAL_MS,
  computeProjectSignature,
  loadProjectFromStorage,
  saveProjectToStorage,
} from './utils/projectStorage';
import {
  createVaultCheckpoint,
  listCharactersFromVault,
  listVaultCheckpoints,
  loadLatestProjectFromVault,
  saveBackgroundTask,
  saveProjectToVault,
} from './core/persistentMemory';
import {
  EvolutionState,
  isCycleDue,
  loadEvolutionStateLocal,
  runMonotonicUpgradeCycle,
  saveEvolutionStateLocal,
} from './core/evolutionEngine';
import { CharacterIdentitySheet, loadCharactersLocal } from './core/characterStudio';
import { backgroundManager } from './core/backgroundManager';
import { systemGovernor } from './core/systemGovernor';
import {
  createShreeKrishnaTrailerRequest,
  generateProjectFromPrompt,
} from './engine/promptDirector';

// Initial default demo project so the editor is immediately playable & testable
const createInitialProject = (): Project => ({
  id: 'proj_default_1',
  name: 'Cyberpunk Neon Odyssey',
  aspectRatio: '16:9',
  resolution: RESOLUTION_PRESETS['16:9'][0],
  fps: 30,
  duration: 15,
  currentTime: 0,
  isPlaying: false,
  loop: true,
  videoClips: [
    {
      id: 'clip_1',
      name: 'Act 1: Neon Grid Highway',
      startTime: 0,
      duration: 5,
      layer: 'video',
      prompt: 'Cyberpunk perspective grid highway with glowing digital sun',
      generatorType: 'cyber_city',
      style: 'cyberpunk_neon',
      speed: 1,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [
        { time: 0, transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 } },
        { time: 5, transform: { x: 0, y: 0, scale: 1.15, rotation: 0, opacity: 1 } },
      ],
      transitionIn: { type: 'none', duration: 0.5 },
      transitionOut: { type: 'whip_pan', duration: 0.6 },
      colorGrade: 'cyber_neon',
      filterSettings: {
        brightness: 1.05,
        contrast: 1.2,
        saturation: 1.3,
        blur: 0,
        hueRotate: 0,
        sepia: 0,
        invert: 0,
        vignette: 0.3,
        filmGrain: 0.15,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
      kenBurns: { enabled: true, startScale: 1, endScale: 1.15, startPanX: -0.1, endPanX: 0.1, startPanY: 0, endPanY: 0 },
      seed: 1042,
    },
    {
      id: 'clip_2',
      name: 'Act 2: Particle Vortex',
      startTime: 5,
      duration: 5,
      layer: 'video',
      prompt: 'Hyperspace particle vortex swirling with glowing physics',
      generatorType: 'particle_vortex',
      style: 'cyberpunk_neon',
      speed: 1.25,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [],
      transitionIn: { type: 'whip_pan', duration: 0.6 },
      transitionOut: { type: 'zoom_blur', duration: 0.6 },
      colorGrade: 'teal_orange',
      filterSettings: {
        brightness: 1,
        contrast: 1.15,
        saturation: 1.2,
        blur: 0,
        hueRotate: 0,
        sepia: 0,
        invert: 0,
        vignette: 0.25,
        filmGrain: 0.1,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
      kenBurns: { enabled: false, startScale: 1, endScale: 1.2, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
      seed: 8521,
    },
    {
      id: 'clip_3',
      name: 'Act 3: Deep Nebula Climax',
      startTime: 10,
      duration: 5,
      layer: 'video',
      prompt: 'Cosmic nebula starfield with orbital accretion glow',
      generatorType: 'space_nebula',
      style: 'cinematic_photoreal',
      speed: 1,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [],
      transitionIn: { type: 'zoom_blur', duration: 0.6 },
      transitionOut: { type: 'none', duration: 0.5 },
      colorGrade: 'monochrome_noir',
      filterSettings: {
        brightness: 1,
        contrast: 1.25,
        saturation: 1.1,
        blur: 0,
        hueRotate: 0,
        sepia: 0,
        invert: 0,
        vignette: 0.4,
        filmGrain: 0.2,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
      kenBurns: { enabled: true, startScale: 1.15, endScale: 1, startPanX: 0.15, endPanX: -0.15, startPanY: 0, endPanY: 0 },
      seed: 3940,
    },
  ],
  brollClips: [],
  textClips: [
    {
      id: 'text_1',
      text: 'JARSOW STUDIO',
      startTime: 0.5,
      duration: 4.0,
      layer: 'text',
      animation: 'typewriter',
      fontSize: 42,
      fontFamily: 'Plus Jakarta Sans',
      color: '#ffffff',
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      position: { x: 50, y: 82 },
      alignment: 'center',
    },
    {
      id: 'text_2',
      text: '100% PRIVATE · OFFLINE RENDERING',
      startTime: 5.5,
      duration: 4.0,
      layer: 'text',
      animation: 'bounce',
      fontSize: 34,
      fontFamily: 'Plus Jakarta Sans',
      color: '#38bdf8',
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      position: { x: 50, y: 82 },
      alignment: 'center',
    },
  ],
  audioClips: [
    {
      id: 'audio_1',
      name: 'Synthwave Bassline Arp',
      startTime: 0,
      duration: 15,
      layer: 'audio',
      synthType: 'synthwave_bass',
      volume: 0.85,
      fadeIn: 1.0,
      fadeOut: 1.5,
      pitch: 1.0,
      mute: false,
      ducking: false,
    },
  ],
  effectClips: [
    {
      id: 'eff_1',
      name: 'Anamorphic Lens Flare',
      startTime: 0,
      duration: 15,
      layer: 'effect',
      effectType: 'anamorphic_flare',
      intensity: 0.35,
    },
  ],
  selectedClipId: 'clip_1',
  selectedLayer: 'video',
  timelineZoom: 45,
  snapToGrid: true,
  volume: 0.8,
});

const TRANSIENT_ONLY_KEYS = new Set<keyof Project>([
  'currentTime',
  'isPlaying',
  'timelineZoom',
  'selectedClipId',
  'selectedLayer',
  'volume',
]);

function isSubstantiveEdit(partial: Partial<Project>): boolean {
  return (Object.keys(partial) as Array<keyof Project>).some(
    (k) => !TRANSIENT_ONLY_KEYS.has(k)
  );
}

export default function App() {
  const initialLoadedRef = useRef<ReturnType<typeof loadProjectFromStorage> | null>(null);
  if (initialLoadedRef.current === null) {
    initialLoadedRef.current = loadProjectFromStorage();
  }

  const [project, setProject] = useState<Project>(() => {
    return initialLoadedRef.current?.project || createInitialProject();
  });

  const [lastSavedAt, setLastSavedAt] = useState<number | null>(
    () => initialLoadedRef.current?.savedAt || null
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [isGeneratingTrailer, setIsGeneratingTrailer] = useState<boolean>(false);

  const [pastHistory, setPastHistory] = useState<Project[]>([]);
  const [futureHistory, setFutureHistory] = useState<Project[]>([]);

  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const [isJobsModalOpen, setIsJobsModalOpen] = useState(false);
  const [isAIHubModalOpen, setIsAIHubModalOpen] = useState(false);
  const [isImageStudioOpen, setIsImageStudioOpen] = useState(false);
  const [isSakugaModalOpen, setIsSakugaModalOpen] = useState(false);
  const [isCharacterModalOpen, setIsCharacterModalOpen] = useState(false);
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false);
  const [isEvolutionModalOpen, setIsEvolutionModalOpen] = useState(false);
  const [evolutionState, setEvolutionState] = useState<EvolutionState>(() => loadEvolutionStateLocal());
  const [isRunningEvolution, setIsRunningEvolution] = useState(false);
  const evolutionStateRef = useRef(evolutionState);
  evolutionStateRef.current = evolutionState;
  const [transitionPickerClipId, setTransitionPickerClipId] = useState<string | null>(null);

  const projectRef = useRef(project);
  projectRef.current = project;

  const hasUnsavedRef = useRef(hasUnsavedChanges);
  hasUnsavedRef.current = hasUnsavedChanges;

  const lastSavedSigRef = useRef<string>(computeProjectSignature(project));

  const performSaveNow = useCallback((targetProject?: Project, force: boolean = false) => {
    const candidate = targetProject || projectRef.current;
    const sig = computeProjectSignature(candidate);
    if (!force && sig === lastSavedSigRef.current && !hasUnsavedRef.current) {
      return true;
    }
    if (!systemGovernor.breakers.storage.canExecute()) {
      return false;
    }
    const res = saveProjectToStorage(candidate);
    // Mirror every save into the long-term IndexedDB no-forgetting vault
    saveProjectToVault(candidate).catch(() => {});
    if (res.ok && res.savedAt) {
      systemGovernor.breakers.storage.recordSuccess();
      lastSavedSigRef.current = sig;
      setLastSavedAt(res.savedAt);
      setHasUnsavedChanges(false);
    } else {
      systemGovernor.breakers.storage.recordFailure();
    }
    return res.ok;
  }, []);

  // Register offline Service Worker & recover from IndexedDB vault if localStorage was cleared
  useEffect(() => {
    backgroundManager.registerServiceWorker().catch(() => {});
    if (!initialLoadedRef.current?.project) {
      loadLatestProjectFromVault().then((vaultProj) => {
        if (vaultProj) {
          setProject(vaultProj);
          lastSavedSigRef.current = computeProjectSignature(vaultProj);
        }
      }).catch(() => {});
    }
  }, []);

  // Independent 24-hour monotonic upgrade runner (never mutates/deletes project data)
  const runEvolutionCycle = useCallback(async (source: 'scheduled_24h' | 'manual') => {
    setIsRunningEvolution(true);
    try {
      const currentProj = projectRef.current;
      const prevEvo = evolutionStateRef.current;
      const nextNum = prevEvo.cycleCount + 1;
      const cpLabel = `Pre-Upgrade Cycle #${nextNum}`;
      // Mandatory zero-memory-loss safety checkpoint before every cycle
      const cp = await createVaultCheckpoint(currentProj, cpLabel);
      await saveProjectToVault(currentProj);

      const [vaultChars, cps, bgState] = await Promise.all([
        listCharactersFromVault<CharacterIdentitySheet>(),
        listVaultCheckpoints(),
        backgroundManager.getState(),
      ]);
      const characters = vaultChars.length > 0 ? vaultChars : loadCharactersLocal();

      const result = runMonotonicUpgradeCycle(prevEvo, {
        project: currentProj,
        characters,
        governorSnapshot: systemGovernor.getSnapshot(),
        storagePersisted: bgState.storagePersisted,
        checkpointCount: cps.length,
        serviceWorkerActive: bgState.serviceWorkerActive,
        checkpointId: cp?.id || null,
        checkpointLabel: cpLabel,
        source,
      });

      setEvolutionState(result.nextState);
      evolutionStateRef.current = result.nextState;
      saveEvolutionStateLocal(result.nextState);

      const now = Date.now();
      saveBackgroundTask({
        id: `task_evo_${now}`,
        title: result.record.summary,
        kind: 'checkpoint',
        status: 'completed',
        progress: 100,
        createdAt: now,
        updatedAt: now,
      }).catch(() => {});

      if (source === 'scheduled_24h') {
        backgroundManager.sendNotification(
          `JARSOW Daily Upgrade · Lv.${result.nextState.overallLevel}`,
          result.record.summary
        );
      }
    } finally {
      setIsRunningEvolution(false);
    }
  }, []);

  // Gentle independent catch-up check on launch + hourly check while open
  useEffect(() => {
    const bootTimer = window.setTimeout(() => {
      if (isCycleDue(evolutionStateRef.current)) {
        runEvolutionCycle('scheduled_24h').catch(() => {});
      }
    }, 2500);
    const hourlyTimer = window.setInterval(() => {
      if (isCycleDue(evolutionStateRef.current)) {
        runEvolutionCycle('scheduled_24h').catch(() => {});
      }
    }, 60 * 60 * 1000);
    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(hourlyTimer);
    };
  }, [runEvolutionCycle]);

  const handleToggleEvolutionEnabled = useCallback((enabled: boolean) => {
    setEvolutionState((prev) => {
      const next = { ...prev, enabled };
      evolutionStateRef.current = next;
      saveEvolutionStateLocal(next);
      return next;
    });
  }, []);

  // 30-second smart dirty-checked auto-save + tab hide / unload recovery flush + periodic vault checkpoints
  useEffect(() => {
    let ticks = 0;
    const intervalId = window.setInterval(() => {
      if (hasUnsavedRef.current) {
        performSaveNow(projectRef.current, false);
        ticks++;
        if (ticks % 4 === 0) {
          createVaultCheckpoint(projectRef.current, 'Auto Checkpoint').catch(() => {});
        }
      }
    }, AUTOSAVE_INTERVAL_MS);

    const flushSave = () => {
      if (hasUnsavedRef.current) {
        saveProjectToStorage(projectRef.current);
        saveProjectToVault(projectRef.current).catch(() => {});
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    window.addEventListener('beforeunload', flushSave);
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('beforeunload', flushSave);
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [performSaveNow]);

  const applyNewProjectSnapshot = useCallback(
    (nextProj: Project, recordHistory: boolean = true) => {
      const prevProj = projectRef.current;
      if (recordHistory) {
        setPastHistory((prev) => [...prev.slice(-19), prevProj]);
        setFutureHistory([]);
      }
      if (prevProj.id !== nextProj.id) {
        createVaultCheckpoint(prevProj, `Before: ${nextProj.name}`).catch(() => {});
      }
      setProject(nextProj);
      setHasUnsavedChanges(true);
      performSaveNow(nextProj, true);
    },
    [performSaveNow]
  );

  // Clean state update (no side-effect setState inside React updater callback)
  const handleUpdateProject = useCallback((partial: Partial<Project>) => {
    const substantive = isSubstantiveEdit(partial);
    const prevSnapshot = projectRef.current;
    if (substantive) {
      setPastHistory((hist) => [...hist.slice(-19), prevSnapshot]);
      setFutureHistory([]);
      setHasUnsavedChanges(true);
    }
    setProject((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleUndo = useCallback(() => {
    setPastHistory((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFutureHistory((fut) => [projectRef.current, ...fut.slice(0, 29)]);
      setProject({ ...previous, isPlaying: false });
      setHasUnsavedChanges(true);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFutureHistory((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setPastHistory((prev) => [...prev.slice(-29), projectRef.current]);
      setProject({ ...next, isPlaying: false });
      setHasUnsavedChanges(true);
      return fut.slice(1);
    });
  }, []);

  // Global Save (Ctrl/Cmd+S) and Undo/Redo (Ctrl/Cmd+Z, Ctrl/Cmd+Y) shortcuts
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        performSaveNow(projectRef.current);
        return;
      }

      if (isEditingText) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [handleUndo, handleRedo, performSaveNow]);

  const handleSelectClip = useCallback(
    (clipId: string | null, layer: 'video' | 'broll' | 'text' | 'audio' | 'effect' | null = 'video') => {
      setProject((prev) => ({
        ...prev,
        selectedClipId: clipId,
        selectedLayer: layer,
      }));
    },
    []
  );

  const handleNewProject = useCallback(() => {
    const fresh = createInitialProject();
    fresh.id = `proj_${Date.now()}`;
    fresh.name = 'Untitled Project';
    applyNewProjectSnapshot(fresh, true);
  }, [applyNewProjectSnapshot]);

  const handleQuickShreeKrishnaTrailer = useCallback(async () => {
    if (isGeneratingTrailer) return;
    setIsGeneratingTrailer(true);
    try {
      const req = createShreeKrishnaTrailerRequest(projectRef.current.aspectRatio || '16:9');
      const trailerProject = await generateProjectFromPrompt(req);
      applyNewProjectSnapshot(trailerProject, true);
    } finally {
      setIsGeneratingTrailer(false);
    }
  }, [isGeneratingTrailer, applyNewProjectSnapshot]);

  return (
    <ErrorBoundary>
    <div className="flex flex-col h-screen w-screen bg-neutral-950 text-neutral-100 overflow-hidden font-sans">
      {/* Top Header */}
      <Header
        projectName={project.name}
        resolutionCategory={project.resolution.category}
        duration={project.duration}
        lastSavedAt={lastSavedAt}
        hasUnsavedChanges={hasUnsavedChanges}
        isGeneratingTrailer={isGeneratingTrailer}
        onSaveNow={() => performSaveNow(projectRef.current, true)}
        onQuickKrishnaTrailer={handleQuickShreeKrishnaTrailer}
        onOpenAIHubModal={() => setIsAIHubModalOpen(true)}
        onOpenPromptModal={() => setIsPromptModalOpen(true)}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        onOpenMediaModal={() => setIsMediaModalOpen(true)}
        onOpenImageStudioModal={() => setIsImageStudioOpen(true)}
        onOpenSakugaModal={() => setIsSakugaModalOpen(true)}
        onOpenCharacterModal={() => setIsCharacterModalOpen(true)}
        onOpenVaultModal={() => setIsVaultModalOpen(true)}
        onOpenEvolutionModal={() => setIsEvolutionModalOpen(true)}
        onOpenJobsModal={() => setIsJobsModalOpen(true)}
        onNewProject={handleNewProject}
        evolutionLevel={evolutionState.overallLevel}
      />

      {/* Center Body (Split between Preview Canvas and Manual Inspector Panel) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left / Center Viewport */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <PreviewPlayer
            project={project}
            onUpdateProject={handleUpdateProject}
            onSelectClip={(id) => handleSelectClip(id, 'video')}
          />
        </div>

        {/* Right Manual Inspector Panel */}
        <div className="shrink-0 h-full">
          <InspectorPanel
            project={project}
            onUpdateProject={handleUpdateProject}
            onOpenImageStudio={() => setIsImageStudioOpen(true)}
            onOpenCharacterModal={() => setIsCharacterModalOpen(true)}
          />
        </div>
      </div>

      {/* Bottom Multi-Layer Timeline */}
      <div className="h-64 border-t border-neutral-800 shrink-0 z-20">
        <Timeline
          project={project}
          canUndo={pastHistory.length > 0}
          canRedo={futureHistory.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onUpdateProject={handleUpdateProject}
          onSelectClip={handleSelectClip}
          onOpenTransitionPicker={(clipId) => setTransitionPickerClipId(clipId)}
        />
      </div>

      {/* Modals */}
      <AIPromptModal
        isOpen={isPromptModalOpen}
        onClose={() => setIsPromptModalOpen(false)}
        onGenerated={(newProject) => applyNewProjectSnapshot(newProject, true)}
        onOpenAIHub={() => {
          setIsPromptModalOpen(false);
          setIsAIHubModalOpen(true);
        }}
      />

      <AIHubModal
        isOpen={isAIHubModalOpen}
        onClose={() => setIsAIHubModalOpen(false)}
        defaultAspectRatio={project.aspectRatio}
        onProjectBuilt={(newProject) => applyNewProjectSnapshot(newProject, true)}
      />

      <FreeImageStudioModal
        isOpen={isImageStudioOpen}
        onClose={() => setIsImageStudioOpen(false)}
        project={project}
        onUpdateProject={handleUpdateProject}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        project={project}
      />

      <MediaLibraryModal
        isOpen={isMediaModalOpen}
        onClose={() => setIsMediaModalOpen(false)}
        project={project}
        onUpdateProject={handleUpdateProject}
      />

      <TransitionPickerModal
        clipId={transitionPickerClipId}
        project={project}
        onClose={() => setTransitionPickerClipId(null)}
        onUpdateProject={handleUpdateProject}
      />

      <JobQueueModal
        isOpen={isJobsModalOpen}
        onClose={() => setIsJobsModalOpen(false)}
      />

      <SakugaStudioModal
        isOpen={isSakugaModalOpen}
        onClose={() => setIsSakugaModalOpen(false)}
        project={project}
        onUpdateProject={handleUpdateProject}
        onLoadProject={(next) => applyNewProjectSnapshot(next, true)}
      />

      <CharacterStudioModal
        isOpen={isCharacterModalOpen}
        onClose={() => setIsCharacterModalOpen(false)}
        project={project}
        onUpdateProject={handleUpdateProject}
      />

      <BackgroundVaultModal
        isOpen={isVaultModalOpen}
        onClose={() => setIsVaultModalOpen(false)}
        project={project}
        onRestoreProject={(restored) => applyNewProjectSnapshot(restored, true)}
      />

      <EvolutionModal
        isOpen={isEvolutionModalOpen}
        onClose={() => setIsEvolutionModalOpen(false)}
        state={evolutionState}
        isRunningCycle={isRunningEvolution}
        onToggleEnabled={handleToggleEvolutionEnabled}
        onRunCycleNow={() => {
          runEvolutionCycle('manual').catch(() => {});
        }}
        onOpenVault={() => setIsVaultModalOpen(true)}
        onNavigateTarget={(target) => {
          if (target === 'characters') setIsCharacterModalOpen(true);
          else if (target === 'vault') setIsVaultModalOpen(true);
          else if (target === 'sakuga') setIsSakugaModalOpen(true);
          else if (target === 'images') setIsImageStudioOpen(true);
          else if (target === 'export') setIsExportModalOpen(true);
        }}
      />

      <OfflineIndicator />
    </div>
    </ErrorBoundary>
  );
}
