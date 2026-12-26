import React, { useState, useEffect } from 'react';
import {
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  Video,
  Sparkles,
  ShieldCheck,
  Play,
} from 'lucide-react';
import { Project, ExportOptions, RESOLUTION_PRESETS } from '../types/video';
import { videoExporter, ExportProgress } from '../engine/videoExporter';
import { backgroundManager } from '../core/backgroundManager';
import { createVaultCheckpoint, saveBackgroundTask } from '../core/persistentMemory';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  project,
}) => {
  const currentAspect = project.aspectRatio || '16:9';
  const availableResolutions = RESOLUTION_PRESETS[currentAspect] || RESOLUTION_PRESETS['16:9'];

  const [selectedRes, setSelectedRes] = useState(availableResolutions[0]);
  const [fps, setFps] = useState<24 | 30 | 60>(30);
  const [format, setFormat] = useState<'webm' | 'mp4'>('webm');
  const [quality, setQuality] = useState<'standard' | 'high' | 'ultra_4k'>('high');

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const cancelledRef = React.useRef(false);

  useEffect(() => {
    if (availableResolutions && availableResolutions.length > 0) {
      const match = availableResolutions.find((r) => r.width === selectedRes.width && r.height === selectedRes.height);
      if (!match) {
        setSelectedRes(availableResolutions[0]);
      }
    }
  }, [availableResolutions, selectedRes]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isExporting, onClose]);

  useEffect(() => {
    const url = progress?.blobUrl;
    return () => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [progress?.blobUrl]);

  if (!isOpen) return null;

  const handleStartExport = async () => {
    if (progress?.blobUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(progress.blobUrl);
    }
    cancelledRef.current = false;
    setIsExporting(true);
    setProgress({
      currentFrame: 0,
      totalFrames: Math.ceil(project.duration * fps),
      progressPercent: 0,
      fps,
      status: 'preparing',
    });

    // Save a protective checkpoint before long renders
    createVaultCheckpoint(project, `Pre-Export · ${selectedRes.label}`).catch(() => {});

    const options: ExportOptions = {
      resolution: selectedRes,
      fps,
      format,
      quality,
    };

    try {
      await videoExporter.exportVideo(project, options, (p) => {
        setProgress(p);
      });
      const now = Date.now();
      saveBackgroundTask({
        id: `task_exp_${now}`,
        title: `Exported ${project.name} (${selectedRes.width}×${selectedRes.height} ${fps}fps)`,
        kind: 'export_prep',
        status: 'completed',
        progress: 100,
        createdAt: now,
        updatedAt: now,
      }).catch(() => {});
      backgroundManager.sendNotification(
        'JARSOW Export Complete',
        `"${project.name}" finished rendering at ${selectedRes.width}×${selectedRes.height} (${fps}fps).`
      );
    } catch (err: unknown) {
      if (!cancelledRef.current) {
        const msg = err instanceof Error ? err.message : 'Export error';
        setProgress((prev) =>
          prev
            ? { ...prev, status: 'error', errorMessage: msg }
            : null
        );
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    videoExporter.cancel();
    setIsExporting(false);
    setProgress(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
      <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Export High-Resolution Video</h3>
              <p className="text-xs text-neutral-400">
                100% Client-Side Render · Complete Data Privacy
              </p>
            </div>
          </div>

          {!isExporting && (
            <button
              onClick={onClose}
              aria-label="Close export dialog"
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Active Exporting State */}
          {progress && progress.status !== 'error' ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-200">
                  {progress.status === 'completed'
                    ? 'Export Complete!'
                    : `Rendering Frames (${progress.currentFrame} / ${progress.totalFrames})`}
                </span>
                <span className="font-mono text-emerald-400 font-bold">
                  {progress.progressPercent}%
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-3 bg-neutral-950 rounded-full overflow-hidden border border-neutral-800 p-0.5">
                <div
                  style={{ width: `${progress.progressPercent}%` }}
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-150"
                />
              </div>

              {progress.status === 'completed' && progress.blobUrl && (
                <div className="p-4 bg-emerald-950/40 border border-emerald-800/60 rounded-lg space-y-3">
                  <div className="flex items-center gap-2 text-emerald-300 font-semibold text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Your video has been rendered and encoded successfully!</span>
                  </div>

                  <div className="text-[11px] text-neutral-400">
                    Resolution: <span className="text-white font-mono">{selectedRes.width}×{selectedRes.height}</span> · File Size: <span className="text-white font-mono">{progress.fileSizeMb || 4.2} MB</span>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <a
                      href={progress.blobUrl}
                      download={`${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${selectedRes.width}p.${format}`}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Video File</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Configure Export Form */
            <div className="space-y-4">
              {/* Resolution Preset */}
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                  Export Resolution
                </label>
                <div className="space-y-1.5">
                  {availableResolutions.map((res, idx) => (
                    <button
                      key={idx}
                      onClick={() => setSelectedRes(res)}
                      className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-colors ${
                        selectedRes.width === res.width
                          ? 'bg-emerald-950/40 border-emerald-500/70 text-white shadow-sm'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <div>
                        <span className="text-xs font-semibold block">{res.label}</span>
                        <span className="text-[10px] text-neutral-500 font-mono">
                          {res.width} × {res.height} px
                        </span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-neutral-300">
                        {res.category}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Frame Rate & Quality */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                    Frame Rate
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {[24, 30, 60].map((f) => (
                      <button
                        key={f}
                        onClick={() => setFps(f as any)}
                        className={`py-1.5 rounded text-xs font-mono font-medium border transition-colors ${
                          fps === f
                            ? 'bg-neutral-800 border-neutral-600 text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                        }`}
                      >
                        {f} fps
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                    Render Quality
                  </label>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as any)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-xs text-white focus:outline-none"
                  >
                    <option value="standard">Standard HD (8 Mbps)</option>
                    <option value="high">High Definition (14 Mbps)</option>
                    <option value="ultra_4k">Ultra Pro Master (28 Mbps)</option>
                  </select>
                </div>
              </div>

              {/* File Container Format */}
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                  File Format
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setFormat('webm')}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      format === 'webm'
                        ? 'bg-neutral-800 border-neutral-600 text-white'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                    }`}
                  >
                    <span className="text-xs font-semibold block">WebM (VP9/VP8)</span>
                    <span className="text-[10px] text-neutral-500">Universal Web & HD Stream</span>
                  </button>

                  <button
                    onClick={() => setFormat('mp4')}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      format === 'mp4'
                        ? 'bg-neutral-800 border-neutral-600 text-white'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                    }`}
                  >
                    <span className="text-xs font-semibold block">MP4 (H.264/AVC)</span>
                    <span className="text-[10px] text-neutral-500">Social Media & Devices</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-neutral-800 bg-neutral-900/90">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Encodes directly on device</span>
          </div>

          <div className="flex items-center gap-2">
            {isExporting ? (
              <button
                onClick={handleCancel}
                className="px-4 py-2 text-xs text-rose-400 hover:text-rose-300 font-medium transition-colors"
              >
                Cancel Export
              </button>
            ) : progress?.status === 'completed' ? (
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg font-medium transition-colors"
              >
                Close
              </button>
            ) : (
              <>
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-xs text-neutral-400 hover:text-white font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleStartExport}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-white text-neutral-900 hover:bg-neutral-100 font-semibold text-xs shadow-md transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Start Rendering</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
