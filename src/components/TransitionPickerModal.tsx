import React, { useEffect } from 'react';
import { X, Zap, Check } from 'lucide-react';
import { Project, TransitionType } from '../types/video';

interface TransitionPickerModalProps {
  clipId: string | null;
  project: Project;
  onClose: () => void;
  onUpdateProject: (partial: Partial<Project>) => void;
}

export const TransitionPickerModal: React.FC<TransitionPickerModalProps> = ({
  clipId,
  project,
  onClose,
  onUpdateProject,
}) => {
  useEffect(() => {
    if (!clipId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clipId, onClose]);

  if (!clipId) return null;

  const clip = project.videoClips.find((c) => c.id === clipId);
  if (!clip) return null;

  const transitions: { id: TransitionType; name: string; desc: string }[] = [
    { id: 'none', name: 'Straight Cut', desc: 'No transition between scenes' },
    { id: 'dissolve', name: 'Crossfade / Dissolve', desc: 'Smooth cinematic transparency dissolve' },
    { id: 'whip_pan', name: 'Whip Pan Blur', desc: 'High-speed camera sweep with motion blur' },
    { id: 'zoom_blur', name: 'Zoom Blur Flare', desc: 'Fast optical crash zoom into next scene' },
    { id: 'wipe_left', name: 'Curtain Wipe', desc: 'Clean graphic horizontal sweep wipe' },
    { id: 'wipe_circle', name: 'Iris Circle Wipe', desc: 'Classic cinematic expanding circle reveal' },
    { id: 'glitch', name: 'Cyberpunk Glitch', desc: 'Digital chromatic RGB slice displacement' },
    { id: 'light_leak', name: 'Anamorphic Light Leak', desc: 'Golden warm lens flare transition' },
  ];

  const currentType = clip.transitionOut?.type || 'none';
  const currentDuration = clip.transitionOut?.duration || 0.6;

  const handleSelectTransition = (type: TransitionType) => {
    const updated = project.videoClips.map((c) =>
      c.id === clip.id
        ? {
            ...c,
            transitionOut: {
              type,
              duration: currentDuration,
            },
          }
        : c
    );
    onUpdateProject({ videoClips: updated });
  };

  const handleUpdateDuration = (duration: number) => {
    const updated = project.videoClips.map((c) =>
      c.id === clip.id
        ? {
            ...c,
            transitionOut: {
              type: currentType,
              duration,
            },
          }
        : c
    );
    onUpdateProject({ videoClips: updated });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm select-none">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-800 bg-neutral-900/90">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold text-white">Custom Clip Transition</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-white rounded hover:bg-neutral-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {transitions.map((t) => (
              <button
                key={t.id}
                onClick={() => handleSelectTransition(t.id)}
                className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-colors ${
                  currentType === t.id
                    ? 'bg-amber-950/40 border-amber-500/70 text-white'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold block">{t.name}</div>
                  <div className="text-[10px] text-neutral-500">{t.desc}</div>
                </div>
                {currentType === t.id && <Check className="w-4 h-4 text-amber-400 shrink-0" />}
              </button>
            ))}
          </div>

          {currentType !== 'none' && (
            <div className="pt-3 border-t border-neutral-800">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-neutral-400">Transition Duration</span>
                <span className="font-mono text-amber-300 font-bold">{currentDuration}s</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="1.5"
                step="0.1"
                value={currentDuration}
                onChange={(e) => handleUpdateDuration(parseFloat(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 border-t border-neutral-800 bg-neutral-900/90">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs bg-white text-neutral-900 hover:bg-neutral-100 rounded-lg font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
