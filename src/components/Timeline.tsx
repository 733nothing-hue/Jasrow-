import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import {
  Scissors,
  Trash2,
  Copy,
  ZoomIn,
  ZoomOut,
  Magnet,
  Type,
  Music,
  Sparkles,
  Layers,
  Zap,
  Undo2,
  Redo2,
  Maximize2,
} from 'lucide-react';
import {
  Project,
  VideoClip,
  TextOverlayClip,
  AudioClip,
  EffectOverlayClip,
} from '../types/video';
import {
  formatTimecode,
  splitClipAtTime,
  findNextSnapPoint,
} from '../utils/timelineMath';

interface TimelineProps {
  project: Project;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onUpdateProject: (partial: Partial<Project>) => void;
  onSelectClip: (clipId: string | null, layer: 'video' | 'broll' | 'text' | 'audio' | 'effect' | null) => void;
  onOpenTransitionPicker: (clipId: string) => void;
}

type LayerType = 'video' | 'broll' | 'text' | 'audio' | 'effect';

export const Timeline: React.FC<TimelineProps> = React.memo(({
  project,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onUpdateProject,
  onSelectClip,
  onOpenTransitionPicker,
}) => {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [resizingClip, setResizingClip] = useState<{
    clipId: string;
    layer: LayerType;
    edge: 'start' | 'end';
    initialStart: number;
    initialDuration: number;
    startX: number;
  } | null>(null);

  const [draggingClip, setDraggingClip] = useState<{
    clipId: string;
    layer: LayerType;
    initialStart: number;
    duration: number;
    startX: number;
  } | null>(null);

  // Zoom pixels per second (allow zooming down to 4px/sec so 15m/60s trailers fit comfortably)
  const zoom = project.timelineZoom || 40;
  const totalWidth = Math.max(900, project.duration * zoom + 200);

  // Split selected clip at current playhead
  const handleSplitAtPlayhead = useCallback(() => {
    if (!project.selectedClipId) return;

    if (project.selectedLayer === 'video') {
      const clipIndex = project.videoClips.findIndex((c) => c.id === project.selectedClipId);
      if (clipIndex === -1) return;
      const clip = project.videoClips[clipIndex];

      const splitResult = splitClipAtTime(clip, project.currentTime);
      if (!splitResult) return;

      const [partA, partB] = splitResult;
      const updated = [...project.videoClips];
      updated.splice(clipIndex, 1, partA, partB);
      onUpdateProject({ videoClips: updated, selectedClipId: partB.id });
    }
  }, [project.selectedClipId, project.selectedLayer, project.videoClips, project.currentTime, onUpdateProject]);

  // Delete selected clip
  const handleDeleteSelected = useCallback(() => {
    if (!project.selectedClipId) return;

    if (project.selectedLayer === 'video') {
      if (project.videoClips.length <= 1) return;
      const updated = project.videoClips.filter((c) => c.id !== project.selectedClipId);
      onUpdateProject({ videoClips: updated, selectedClipId: updated[0]?.id || null });
    } else if (project.selectedLayer === 'broll') {
      onUpdateProject({
        brollClips: project.brollClips.filter((c) => c.id !== project.selectedClipId),
        selectedClipId: null,
      });
    } else if (project.selectedLayer === 'text') {
      onUpdateProject({
        textClips: project.textClips.filter((c) => c.id !== project.selectedClipId),
        selectedClipId: null,
      });
    } else if (project.selectedLayer === 'audio') {
      onUpdateProject({
        audioClips: project.audioClips.filter((c) => c.id !== project.selectedClipId),
        selectedClipId: null,
      });
    } else if (project.selectedLayer === 'effect') {
      onUpdateProject({
        effectClips: project.effectClips.filter((c) => c.id !== project.selectedClipId),
        selectedClipId: null,
      });
    }
  }, [
    project.selectedClipId,
    project.selectedLayer,
    project.videoClips,
    project.brollClips,
    project.textClips,
    project.audioClips,
    project.effectClips,
    onUpdateProject,
  ]);

  // Duplicate selected clip across any layer
  const handleDuplicateSelected = () => {
    if (!project.selectedClipId) return;

    if (project.selectedLayer === 'video') {
      const clip = project.videoClips.find((c) => c.id === project.selectedClipId);
      if (!clip) return;
      const newClip: VideoClip = {
        ...clip,
        id: `clip_${Date.now()}`,
        name: `${clip.name} (Copy)`,
        startTime: clip.startTime + clip.duration,
      };
      onUpdateProject({
        videoClips: [...project.videoClips, newClip].sort((a, b) => a.startTime - b.startTime),
        selectedClipId: newClip.id,
      });
    } else if (project.selectedLayer === 'broll') {
      const clip = project.brollClips.find((c) => c.id === project.selectedClipId);
      if (!clip) return;
      const newClip = {
        ...clip,
        id: `broll_${Date.now()}`,
        name: `${clip.name} (Copy)`,
        startTime: clip.startTime + clip.duration,
      };
      onUpdateProject({
        brollClips: [...project.brollClips, newClip].sort((a, b) => a.startTime - b.startTime),
        selectedClipId: newClip.id,
      });
    } else if (project.selectedLayer === 'text') {
      const clip = project.textClips.find((c) => c.id === project.selectedClipId);
      if (!clip) return;
      const newClip = {
        ...clip,
        id: `text_${Date.now()}`,
        startTime: clip.startTime + clip.duration,
      };
      onUpdateProject({
        textClips: [...project.textClips, newClip].sort((a, b) => a.startTime - b.startTime),
        selectedClipId: newClip.id,
      });
    } else if (project.selectedLayer === 'audio') {
      const clip = project.audioClips.find((c) => c.id === project.selectedClipId);
      if (!clip) return;
      const newClip = {
        ...clip,
        id: `audio_${Date.now()}`,
        name: `${clip.name} (Copy)`,
        startTime: clip.startTime + clip.duration,
      };
      onUpdateProject({
        audioClips: [...project.audioClips, newClip].sort((a, b) => a.startTime - b.startTime),
        selectedClipId: newClip.id,
      });
    } else if (project.selectedLayer === 'effect') {
      const clip = project.effectClips.find((c) => c.id === project.selectedClipId);
      if (!clip) return;
      const newClip = {
        ...clip,
        id: `eff_${Date.now()}`,
        name: `${clip.name} (Copy)`,
        startTime: clip.startTime + clip.duration,
      };
      onUpdateProject({
        effectClips: [...project.effectClips, newClip].sort((a, b) => a.startTime - b.startTime),
        selectedClipId: newClip.id,
      });
    }
  };

  // Add empty text overlay track clip
  const handleAddTextClip = () => {
    const newText: TextOverlayClip = {
      id: `text_${Date.now()}`,
      text: 'Title Overlay',
      startTime: project.currentTime,
      duration: 3,
      layer: 'text',
      animation: 'slide_up',
      fontSize: 38,
      fontFamily: 'Plus Jakarta Sans',
      color: '#ffffff',
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      position: { x: 50, y: 80 },
      alignment: 'center',
    };
    onUpdateProject({
      textClips: [...project.textClips, newText],
      selectedClipId: newText.id,
      selectedLayer: 'text',
    });
  };

  // Add audio clip
  const handleAddAudioClip = () => {
    const newAudio: AudioClip = {
      id: `audio_${Date.now()}`,
      name: 'Bansuri Flute Track',
      startTime: project.currentTime,
      duration: 10,
      layer: 'audio',
      synthType: 'krishna_bansuri',
      volume: 0.8,
      fadeIn: 1,
      fadeOut: 1,
      pitch: 1,
      mute: false,
      ducking: false,
    };
    onUpdateProject({
      audioClips: [...project.audioClips, newAudio],
      selectedClipId: newAudio.id,
      selectedLayer: 'audio',
    });
  };

  // Add effect clip
  const handleAddEffectClip = () => {
    const newEff: EffectOverlayClip = {
      id: `eff_${Date.now()}`,
      name: 'Anamorphic Lens Flare',
      startTime: project.currentTime,
      duration: 5,
      layer: 'effect',
      effectType: 'anamorphic_flare',
      intensity: 0.45,
    };
    onUpdateProject({
      effectClips: [...project.effectClips, newEff],
      selectedClipId: newEff.id,
      selectedLayer: 'effect',
    });
  };

  // Fit entire timeline cleanly inside scroll container
  const handleFitTimeline = () => {
    const viewportW = scrollContainerRef.current?.clientWidth || 1000;
    const targetZoom = Math.max(4, Math.min(100, Math.floor((viewportW - 60) / Math.max(5, project.duration))));
    onUpdateProject({ timelineZoom: targetZoom });
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
    }
  };

  // Keyboard shortcuts for fast editing (Delete/Backspace to delete, S to split)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && project.selectedClipId) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && project.selectedClipId) {
        e.preventDefault();
        handleSplitAtPlayhead();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project.selectedClipId, handleDeleteSelected, handleSplitAtPlayhead]);

  // Playhead scrubber interactions (works from ruler or empty track lanes!)
  const updatePlayheadFromEvent = useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      if (!rulerRef.current) return;
      const rect = rulerRef.current.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      let targetTime = Math.max(0, Math.min(project.duration, clickX / zoom));

      if (project.snapToGrid) {
        const snapPoints = [
          0,
          project.duration,
          ...project.videoClips.flatMap((c) => [c.startTime, c.startTime + c.duration]),
        ];
        targetTime = findNextSnapPoint(targetTime, snapPoints, 8 / zoom);
      }

      onUpdateProject({ currentTime: targetTime });
    },
    [project.duration, project.snapToGrid, project.videoClips, zoom, onUpdateProject]
  );

  const handleTrackMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setIsScrubbing(true);
    updatePlayheadFromEvent(e);
  };

  // Global mousemove / mouseup for scrubbing, trimming, and dragging clips
  useEffect(() => {
    const updateLayerClip = (
      layer: LayerType,
      clipId: string,
      updater: (c: { startTime: number; duration: number }) => { startTime: number; duration: number }
    ) => {
      if (layer === 'video') {
        onUpdateProject({
          videoClips: project.videoClips.map((c) => (c.id === clipId ? { ...c, ...updater(c) } : c)),
        });
      } else if (layer === 'broll') {
        onUpdateProject({
          brollClips: project.brollClips.map((c) => (c.id === clipId ? { ...c, ...updater(c) } : c)),
        });
      } else if (layer === 'text') {
        onUpdateProject({
          textClips: project.textClips.map((c) => (c.id === clipId ? { ...c, ...updater(c) } : c)),
        });
      } else if (layer === 'audio') {
        onUpdateProject({
          audioClips: project.audioClips.map((c) => (c.id === clipId ? { ...c, ...updater(c) } : c)),
        });
      } else if (layer === 'effect') {
        onUpdateProject({
          effectClips: project.effectClips.map((c) => (c.id === clipId ? { ...c, ...updater(c) } : c)),
        });
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (isScrubbing) {
        updatePlayheadFromEvent(e);
      } else if (resizingClip) {
        const deltaSec = (e.clientX - resizingClip.startX) / zoom;
        updateLayerClip(resizingClip.layer, resizingClip.clipId, () => {
          if (resizingClip.edge === 'end') {
            return {
              startTime: resizingClip.initialStart,
              duration: Math.max(0.5, Number((resizingClip.initialDuration + deltaSec).toFixed(2))),
            };
          } else {
            const newStart = Math.max(
              0,
              Math.min(
                resizingClip.initialStart + resizingClip.initialDuration - 0.5,
                resizingClip.initialStart + deltaSec
              )
            );
            const newDur = Math.max(0.5, resizingClip.initialDuration - (newStart - resizingClip.initialStart));
            return {
              startTime: Number(newStart.toFixed(2)),
              duration: Number(newDur.toFixed(2)),
            };
          }
        });
      } else if (draggingClip) {
        const deltaSec = (e.clientX - draggingClip.startX) / zoom;
        let nextStart = Math.max(0, draggingClip.initialStart + deltaSec);
        if (project.snapToGrid) {
          const snapPoints = [
            0,
            project.currentTime,
            ...project.videoClips
              .filter((c) => c.id !== draggingClip.clipId)
              .flatMap((c) => [c.startTime, c.startTime + c.duration]),
          ];
          nextStart = findNextSnapPoint(nextStart, snapPoints, 8 / zoom);
        }
        nextStart = Number(Math.max(0, nextStart).toFixed(2));
        updateLayerClip(draggingClip.layer, draggingClip.clipId, () => ({
          startTime: nextStart,
          duration: draggingClip.duration,
        }));
      }
    };

    const handleMouseUp = () => {
      setIsScrubbing(false);
      setResizingClip(null);
      setDraggingClip(null);
    };

    if (isScrubbing || resizingClip || draggingClip) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    isScrubbing,
    resizingClip,
    draggingClip,
    zoom,
    project.duration,
    project.snapToGrid,
    project.currentTime,
    project.videoClips,
    project.brollClips,
    project.textClips,
    project.audioClips,
    project.effectClips,
    updatePlayheadFromEvent,
    onUpdateProject,
  ]);

  // Adaptive ruler ticks for 5s..900s timelines (cached via useMemo so playback stays fast)
  const rulerTicks = useMemo(() => {
    const step = zoom < 10 ? 15 : zoom < 22 ? 5 : zoom < 45 ? 2 : 1;
    const majorEvery = zoom < 10 ? 30 : zoom < 25 ? 10 : 5;
    const count = Math.ceil(project.duration / step) + 1;

    return Array.from({ length: count }).map((_, idx) => {
      const sec = idx * step;
      const isMajor = sec % majorEvery === 0;
      return {
        sec,
        leftPx: sec * zoom,
        isMajor,
        label: isMajor ? formatTimecode(sec, project.fps).slice(3, 8) : '',
      };
    });
  }, [project.duration, project.fps, zoom]);

  const playheadPx = project.currentTime * zoom;

  const startClipDrag = (e: React.MouseEvent, clipId: string, layer: LayerType, startTime: number, duration: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectClip(clipId, layer);
    setDraggingClip({
      clipId,
      layer,
      initialStart: startTime,
      duration,
      startX: e.clientX,
    });
  };

  return (
    <div className="flex flex-col h-full bg-neutral-900 select-none overflow-hidden">
      {/* Timeline Controls & Tools Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-neutral-900 border-b border-neutral-800 text-xs shrink-0 gap-2">
        {/* Left Editing Tools */}
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="flex items-center gap-1 px-2 py-1.5 text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-35 disabled:pointer-events-none rounded transition-colors font-medium"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="flex items-center gap-1 px-2 py-1.5 text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-35 disabled:pointer-events-none rounded transition-colors font-medium"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-[1px] h-5 bg-neutral-800 mx-1" />

          <button
            onClick={handleSplitAtPlayhead}
            disabled={!project.selectedClipId}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 disabled:pointer-events-none rounded transition-colors font-medium whitespace-nowrap"
            title="Split selected clip at playhead (S)"
          >
            <Scissors className="w-3.5 h-3.5 text-indigo-400" />
            <span>Split</span>
          </button>

          <button
            onClick={handleDuplicateSelected}
            disabled={!project.selectedClipId}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 disabled:pointer-events-none rounded transition-colors font-medium whitespace-nowrap"
            title="Duplicate selected clip"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>

          <button
            onClick={handleDeleteSelected}
            disabled={!project.selectedClipId}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-rose-300 hover:text-rose-200 bg-neutral-800 hover:bg-rose-950/40 disabled:opacity-40 disabled:pointer-events-none rounded transition-colors font-medium whitespace-nowrap"
            title="Delete selected clip (Del)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>

          <div className="w-[1px] h-5 bg-neutral-800 mx-1" />

          {/* Layer Insert Buttons */}
          <button
            onClick={handleAddTextClip}
            className="flex items-center gap-1 px-2 py-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors whitespace-nowrap"
            title="Add text / subtitle overlay clip"
          >
            <Type className="w-3.5 h-3.5 text-sky-400" />
            <span>+ Text</span>
          </button>

          <button
            onClick={handleAddAudioClip}
            className="flex items-center gap-1 px-2 py-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors whitespace-nowrap"
            title="Add soundtrack / Bansuri audio clip"
          >
            <Music className="w-3.5 h-3.5 text-emerald-400" />
            <span>+ Audio</span>
          </button>

          <button
            onClick={handleAddEffectClip}
            className="flex items-center gap-1 px-2 py-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors whitespace-nowrap"
            title="Add visual adjustment effect layer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>+ Effect</span>
          </button>
        </div>

        {/* Right: Snapping, Fit & Zoom Slider */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onUpdateProject({ snapToGrid: !project.snapToGrid })}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-colors ${
              project.snapToGrid
                ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/40'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
            title="Snap to clip edges & playhead"
          >
            <Magnet className="w-3.5 h-3.5" />
            <span>Snap</span>
          </button>

          <button
            onClick={handleFitTimeline}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 transition-colors"
            title="Fit full project duration inside timeline view"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fit</span>
          </button>

          <div className="flex items-center gap-1.5 pl-2 border-l border-neutral-800">
            <button
              onClick={() => onUpdateProject({ timelineZoom: Math.max(4, zoom - 6) })}
              className="text-neutral-400 hover:text-white p-1"
              title="Zoom Out Timeline"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min="4"
              max="100"
              value={zoom}
              aria-label="Timeline Zoom"
              onChange={(e) => onUpdateProject({ timelineZoom: parseInt(e.target.value, 10) })}
              className="w-20 h-1 accent-indigo-500 bg-neutral-800 rounded appearance-none cursor-pointer"
            />
            <button
              onClick={() => onUpdateProject({ timelineZoom: Math.min(100, zoom + 6) })}
              className="text-neutral-400 hover:text-white p-1"
              title="Zoom In Timeline"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Track Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Track Headers Column */}
        <div className="w-36 bg-neutral-900 border-r border-neutral-800 flex flex-col shrink-0 z-20 shadow-md">
          <div className="h-7 border-b border-neutral-800/80 bg-neutral-950/70 px-3 flex items-center text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">
            Layers
          </div>

          <div className="h-11 border-b border-neutral-800/60 px-3 flex items-center text-xs text-neutral-300 bg-neutral-900/50">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-4 h-4 rounded bg-sky-500/20 text-sky-400 font-mono text-[10px] flex items-center justify-center font-bold">
                T
              </span>
              <span>Text & Titles</span>
            </div>
          </div>

          <div className="h-12 border-b border-neutral-800/60 px-3 flex items-center text-xs text-neutral-300 bg-neutral-900/50">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-4 h-4 rounded bg-violet-500/20 text-violet-400 font-mono text-[10px] flex items-center justify-center font-bold">
                B
              </span>
              <span>B-Roll / PiP</span>
            </div>
          </div>

          <div className="h-16 border-b border-neutral-800/60 px-3 flex items-center text-xs text-neutral-200 bg-neutral-800/30">
            <div className="flex items-center gap-1.5 font-semibold">
              <span className="w-4 h-4 rounded bg-indigo-500/30 text-indigo-400 font-mono text-[10px] flex items-center justify-center font-bold">
                V
              </span>
              <span>Main Video</span>
            </div>
          </div>

          <div className="h-11 border-b border-neutral-800/60 px-3 flex items-center text-xs text-neutral-300 bg-neutral-900/50">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-4 h-4 rounded bg-emerald-500/20 text-emerald-400 font-mono text-[10px] flex items-center justify-center font-bold">
                A
              </span>
              <span>Soundtrack</span>
            </div>
          </div>

          <div className="h-10 border-b border-neutral-800/60 px-3 flex items-center text-xs text-neutral-300 bg-neutral-900/50">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-4 h-4 rounded bg-amber-500/20 text-amber-400 font-mono text-[10px] flex items-center justify-center font-bold">
                FX
              </span>
              <span>Effects / LUT</span>
            </div>
          </div>
        </div>

        {/* Scrollable Tracks Canvas */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-neutral-950"
        >
          <div style={{ width: `${totalWidth}px` }} className="relative h-full flex flex-col">
            {/* Top Ruler Header */}
            <div
              ref={rulerRef}
              onMouseDown={handleTrackMouseDown}
              className="h-7 border-b border-neutral-800 bg-neutral-900/90 relative cursor-pointer select-none"
            >
              {rulerTicks.map((tick) => (
                <div
                  key={tick.sec}
                  style={{ left: `${tick.leftPx}px` }}
                  className="absolute top-0 bottom-0 flex flex-col pointer-events-none"
                >
                  <div
                    className={`w-[1px] ${
                      tick.isMajor ? 'h-3 bg-neutral-500' : 'h-1.5 bg-neutral-700'
                    }`}
                  />
                  {tick.isMajor && (
                    <span className="text-[10px] font-mono tabular-nums text-neutral-500 pl-2 leading-none select-none">
                      {tick.label}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Track 1: Text Overlays */}
            <div
              onMouseDown={handleTrackMouseDown}
              className="h-11 border-b border-neutral-900/80 relative flex items-center px-1 cursor-pointer"
            >
              {project.textClips.map((textClip) => {
                const isSelected = project.selectedClipId === textClip.id;
                const clipX = textClip.startTime * zoom;
                const clipW = Math.max(20, textClip.duration * zoom);

                return (
                  <div
                    key={textClip.id}
                    onMouseDown={(e) => startClipDrag(e, textClip.id, 'text', textClip.startTime, textClip.duration)}
                    style={{ left: `${clipX}px`, width: `${clipW}px` }}
                    className={`absolute h-8 rounded px-2.5 flex items-center text-xs truncate cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'bg-sky-600 text-white ring-2 ring-sky-400 font-semibold shadow-md z-10'
                        : 'bg-sky-950/80 hover:bg-sky-900/90 text-sky-200 border border-sky-800/60'
                    }`}
                  >
                    <Type className="w-3 h-3 mr-1.5 shrink-0" />
                    <span className="truncate">{textClip.text}</span>
                  </div>
                );
              })}
            </div>

            {/* Track 2: B-Roll & PiP */}
            <div
              onMouseDown={handleTrackMouseDown}
              className="h-12 border-b border-neutral-900/80 relative flex items-center px-1 cursor-pointer"
            >
              {project.brollClips.map((broll) => {
                const isSelected = project.selectedClipId === broll.id;
                const clipX = broll.startTime * zoom;
                const clipW = Math.max(20, broll.duration * zoom);

                return (
                  <div
                    key={broll.id}
                    onMouseDown={(e) => startClipDrag(e, broll.id, 'broll', broll.startTime, broll.duration)}
                    style={{ left: `${clipX}px`, width: `${clipW}px` }}
                    className={`absolute h-9 rounded px-2.5 flex items-center text-xs truncate cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'bg-violet-600 text-white ring-2 ring-violet-400 font-semibold shadow-md z-10'
                        : 'bg-violet-950/80 hover:bg-violet-900/90 text-violet-200 border border-violet-800/60'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 mr-1.5 shrink-0 text-violet-400" />
                    <span className="truncate">{broll.name}</span>
                  </div>
                );
              })}
            </div>

            {/* Track 3: Video Clips */}
            <div
              onMouseDown={handleTrackMouseDown}
              className="h-16 border-b border-neutral-900/80 relative flex items-center px-1 cursor-pointer"
            >
              {project.videoClips.map((clip, idx) => {
                const isSelected = project.selectedClipId === clip.id;
                const clipX = clip.startTime * zoom;
                const clipW = Math.max(24, clip.duration * zoom);

                return (
                  <React.Fragment key={clip.id}>
                    <div
                      onMouseDown={(e) => startClipDrag(e, clip.id, 'video', clip.startTime, clip.duration)}
                      style={{ left: `${clipX}px`, width: `${clipW}px` }}
                      className={`absolute h-13 rounded-lg pl-2.5 pr-4 flex flex-col justify-center cursor-grab active:cursor-grabbing overflow-hidden ${
                        isSelected
                          ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white ring-2 ring-indigo-400 shadow-lg z-10'
                          : 'bg-neutral-800/90 hover:bg-neutral-750 text-neutral-200 border border-neutral-700/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span className="text-xs font-semibold truncate leading-tight">
                          {clip.name}
                        </span>
                        {clip.speed !== 1 && (
                          <span className="text-[10px] font-mono px-1 rounded bg-black/40 text-amber-300 shrink-0">
                            {clip.speed}x
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-[10px] text-neutral-300/80 font-mono tabular-nums mt-0.5 truncate">
                        <span className="uppercase text-[9px] tracking-wider font-sans opacity-90 truncate">
                          {clip.generatorType.replace(/_/g, ' ')}
                        </span>
                        <span>·</span>
                        <span>{clip.duration.toFixed(1)}s</span>
                      </div>

                      {/* Left Trim Handle */}
                      {isSelected && (
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setResizingClip({
                              clipId: clip.id,
                              layer: 'video',
                              edge: 'start',
                              initialStart: clip.startTime,
                              initialDuration: clip.duration,
                              startX: e.clientX,
                            });
                          }}
                          className="absolute left-0 top-0 bottom-0 w-2.5 bg-white/40 hover:bg-white cursor-ew-resize rounded-l"
                        />
                      )}

                      {/* Right Trim Handle */}
                      {isSelected && (
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setResizingClip({
                              clipId: clip.id,
                              layer: 'video',
                              edge: 'end',
                              initialStart: clip.startTime,
                              initialDuration: clip.duration,
                              startX: e.clientX,
                            });
                          }}
                          className="absolute right-0 top-0 bottom-0 w-2.5 bg-white/40 hover:bg-white cursor-ew-resize rounded-r"
                        />
                      )}
                    </div>

                    {/* Transition Picker Button */}
                    {idx < project.videoClips.length - 1 && (
                      <button
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTransitionPicker(clip.id);
                        }}
                        style={{
                          left: `${clipX + clipW - (zoom < 25 ? 8 : 12)}px`,
                        }}
                        className={`absolute z-20 ${zoom < 25 ? 'w-4 h-4' : 'w-6 h-6'} rounded-full flex items-center justify-center border shadow-md transition-transform hover:scale-110 ${
                          clip.transitionOut.type !== 'none'
                            ? 'bg-amber-500 border-amber-300 text-neutral-950 font-bold'
                            : 'bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white'
                        }`}
                        title={`Transition: ${clip.transitionOut.type} (${clip.transitionOut.duration}s). Click to change.`}
                      >
                        <Zap className={`${zoom < 25 ? 'w-2.5 h-2.5' : 'w-3 h-3'} fill-current`} />
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Track 4: Audio Clips */}
            <div
              onMouseDown={handleTrackMouseDown}
              className="h-11 border-b border-neutral-900/80 relative flex items-center px-1 cursor-pointer"
            >
              {project.audioClips.map((audio) => {
                const isSelected = project.selectedClipId === audio.id;
                const clipX = audio.startTime * zoom;
                const clipW = Math.max(20, audio.duration * zoom);

                return (
                  <div
                    key={audio.id}
                    onMouseDown={(e) => startClipDrag(e, audio.id, 'audio', audio.startTime, audio.duration)}
                    style={{ left: `${clipX}px`, width: `${clipW}px` }}
                    className={`absolute h-8 rounded px-2.5 flex items-center text-xs truncate cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'bg-emerald-600 text-white ring-2 ring-emerald-400 font-semibold shadow-md z-10'
                        : 'bg-emerald-950/80 hover:bg-emerald-900/90 text-emerald-200 border border-emerald-800/60'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5 mr-1.5 shrink-0 text-emerald-400" />
                    <span className="truncate">{audio.name}</span>
                  </div>
                );
              })}
            </div>

            {/* Track 5: Visual Effects Overlay */}
            <div
              onMouseDown={handleTrackMouseDown}
              className="h-10 border-b border-neutral-900/80 relative flex items-center px-1 cursor-pointer"
            >
              {project.effectClips.map((eff) => {
                const isSelected = project.selectedClipId === eff.id;
                const clipX = eff.startTime * zoom;
                const clipW = Math.max(20, eff.duration * zoom);

                return (
                  <div
                    key={eff.id}
                    onMouseDown={(e) => startClipDrag(e, eff.id, 'effect', eff.startTime, eff.duration)}
                    style={{ left: `${clipX}px`, width: `${clipW}px` }}
                    className={`absolute h-7 rounded px-2.5 flex items-center text-xs truncate cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'bg-amber-600 text-white ring-2 ring-amber-400 font-semibold shadow-md z-10'
                        : 'bg-amber-950/80 hover:bg-amber-900/90 text-amber-200 border border-amber-800/60'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 mr-1.5 shrink-0 text-amber-400" />
                    <span className="truncate">{eff.name}</span>
                  </div>
                );
              })}
            </div>

            {/* Playhead Red Needle Scrub Line */}
            <div
              style={{ left: `${playheadPx}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-red-500 pointer-events-none z-30"
            >
              <div className="w-3.5 h-4 bg-red-500 rounded-b-sm -ml-[6px] shadow-lg flex items-center justify-center">
                <div className="w-1 h-2 bg-white rounded-full opacity-80" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
