import React, { useState, useEffect } from 'react';
import {
  X,
  ListTodo,
  CheckCircle2,
  Clock,
  AlertCircle,
  Cpu,
  Layers,
  Terminal,
  RefreshCw,
} from 'lucide-react';
import { jobManager } from '../core/jobManager';
import { GenerationJob } from '../types/jarsow';
import { modelRegistry } from '../core/modelRegistry';

interface JobQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const JobQueueModal: React.FC<JobQueueModalProps> = ({ isOpen, onClose }) => {
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setJobs(jobManager.listJobs());

    const unsubscribe = jobManager.subscribe((_updated) => {
      setJobs(jobManager.listJobs());
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      unsubscribe();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedJob = jobs.find((j) => j.id === selectedJobId) || jobs[0];
  const systemStatus = modelRegistry.getSystemStatus();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
      <div className="w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col h-[75vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/95">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center">
              <ListTodo className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                JARSOW Generation Jobs & Inference Engine
              </h3>
              <p className="text-xs text-neutral-400">
                Audit generation tasks, execution logs, and model worker statuses
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-2.5 py-1 rounded text-[11px] font-mono bg-neutral-800 border border-neutral-700 text-neutral-300 flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${systemStatus.hasActiveRealWorker ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span>{systemStatus.hasActiveRealWorker ? 'Neural GPU Worker Connected' : 'Procedural Preview Mode'}</span>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors ml-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Split: Left Job List, Right Job Details & Logs */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Job List */}
          <div className="w-80 border-r border-neutral-800 bg-neutral-950/60 overflow-y-auto p-3 space-y-2">
            <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider px-2 py-1">
              Recorded Jobs ({jobs.length})
            </div>

            {jobs.length === 0 ? (
              <div className="p-6 text-center text-xs text-neutral-500">
                No jobs executed yet. Generate a scene to see tracked tasks here.
              </div>
            ) : (
              jobs.map((job) => {
                const isSelected = selectedJob?.id === job.id;
                return (
                  <button
                    key={job.id}
                    onClick={() => setSelectedJobId(job.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-all ${
                      isSelected
                        ? 'bg-neutral-800/90 border-indigo-500/60 text-white shadow-sm'
                        : 'bg-neutral-900/60 border-neutral-800/80 text-neutral-300 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold truncate block max-w-[170px]">
                        {job.title}
                      </span>
                      <span
                        className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-bold ${
                          job.status === 'completed'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : job.status === 'failed'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-indigo-500/20 text-indigo-400'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>

                    <p className="text-[11px] text-neutral-400 truncate mb-1.5">
                      {job.prompt}
                    </p>

                    <div className="flex items-center justify-between text-[10px] text-neutral-500 font-mono">
                      <span>{new Date(job.createdAt).toLocaleTimeString()}</span>
                      <span>{job.engineUsed.isRealNeuralInference ? 'Neural GPU' : 'Procedural Canvas'}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Job Details & Logs */}
          <div className="flex-1 flex flex-col min-w-0 bg-neutral-900 p-6 overflow-y-auto space-y-5">
            {selectedJob ? (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-bold text-white">{selectedJob.title}</h4>
                    <span className="text-[11px] font-mono text-neutral-500">ID: {selectedJob.id}</span>
                  </div>
                  <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 text-xs text-neutral-300 font-sans leading-relaxed">
                    <span className="text-neutral-500 block text-[10px] font-semibold uppercase mb-1">Preserved Prompt</span>
                    {selectedJob.prompt}
                  </div>
                </div>

                {/* Engine Telemetry Card */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 text-xs">
                    <span className="text-neutral-500 block text-[10px] mb-1">Engine Backend</span>
                    <span className="font-semibold text-white block truncate">{selectedJob.engineUsed.modelName}</span>
                    <span className="text-[10px] text-neutral-400 font-mono mt-0.5 block">
                      Type: {selectedJob.engineUsed.backendType}
                    </span>
                  </div>

                  <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 text-xs">
                    <span className="text-neutral-500 block text-[10px] mb-1">Inference Reality</span>
                    <span className={`font-semibold block ${selectedJob.engineUsed.isRealNeuralInference ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {selectedJob.engineUsed.isRealNeuralInference ? 'Real Neural Weights' : 'Procedural Preview Engine'}
                    </span>
                    <span className="text-[10px] text-neutral-500 block mt-0.5">
                      {selectedJob.engineUsed.isRealNeuralInference ? 'Self-hosted cluster' : 'Mathematical Canvas'}
                    </span>
                  </div>

                  <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 text-xs">
                    <span className="text-neutral-500 block text-[10px] mb-1">Execution Status</span>
                    <span className="font-semibold text-white block capitalize">{selectedJob.status}</span>
                    <span className="text-[10px] text-neutral-500 font-mono block mt-0.5">
                      Progress: {selectedJob.progress}%
                    </span>
                  </div>
                </div>

                {/* Step Logs Console */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                    <Terminal className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Audit Execution Logs</span>
                  </div>

                  <div className="p-3 bg-black rounded-lg border border-neutral-800 font-mono text-[11px] space-y-1.5 max-h-56 overflow-y-auto">
                    {selectedJob.logs.map((log, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-neutral-300">
                        <span className="text-neutral-500 shrink-0">
                          [{new Date(log.timestamp).toISOString().split('T')[1].slice(0, 8)}]
                        </span>
                        <span
                          className={`font-semibold uppercase text-[9px] px-1 rounded shrink-0 ${
                            log.level === 'error'
                              ? 'bg-rose-950 text-rose-400'
                              : 'bg-neutral-800 text-neutral-400'
                          }`}
                        >
                          {log.level}
                        </span>
                        <span className="break-all">{log.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-neutral-500">
                Select a job from the left pane to view telemetry and logs.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
