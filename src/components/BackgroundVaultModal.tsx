import React, { useState, useEffect } from 'react';
import {
  X,
  Database,
  Bell,
  Sun,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Smartphone,
  Save,
  Clock,
} from 'lucide-react';
import { Project } from '../types/video';
import {
  backgroundManager,
  BackgroundPermissionsState,
} from '../core/backgroundManager';
import {
  BackgroundQueueTask,
  buildBackupBundle,
  createVaultCheckpoint,
  deleteBackgroundTask,
  deleteVaultCheckpoint,
  formatStorageBytes,
  getVaultStorageEstimate,
  listBackgroundTasks,
  listCharactersFromVault,
  listVaultCheckpoints,
  MemoryCheckpoint,
  parseBackupBundle,
  restoreBackupCheckpoints,
  restoreBackupTasks,
  saveBackgroundTask,
  saveCharacterToVault,
  saveProjectToVault,
  VaultStorageEstimate,
} from '../core/persistentMemory';
import { loadCharactersLocal, saveCharactersLocal } from '../core/characterStudio';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface BackgroundVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  onRestoreProject: (project: Project) => void;
}

export const BackgroundVaultModal: React.FC<BackgroundVaultModalProps> = ({
  isOpen,
  onClose,
  project,
  onRestoreProject,
}) => {
  const [perms, setPerms] = useState<BackgroundPermissionsState | null>(null);
  const [storageEst, setStorageEst] = useState<VaultStorageEstimate>({
    usageBytes: 0,
    quotaBytes: 0,
    usagePercent: 0,
    persisted: false,
  });
  const [checkpoints, setCheckpoints] = useState<MemoryCheckpoint[]>([]);
  const [tasks, setTasks] = useState<BackgroundQueueTask[]>([]);
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const refreshAll = async () => {
    const [est, cps, state, savedTasks] = await Promise.all([
      getVaultStorageEstimate(),
      listVaultCheckpoints(),
      backgroundManager.getState(),
      listBackgroundTasks(),
    ]);
    setStorageEst(est);
    setCheckpoints(cps);
    setPerms(state);
    setTasks(savedTasks);
  };

  useEffect(() => {
    if (!isOpen) return;
    refreshAll().catch(() => {});
    const unsub = backgroundManager.subscribe((s) => setPerms(s));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 2600);
  };

  const handleRequestPersist = async () => {
    const ok = await backgroundManager.requestPersistentStorage();
    await refreshAll();
    flash(ok ? 'Permanent storage permission granted!' : 'Browser declined persistent lock (still backed up in IndexedDB)');
  };

  const handleToggleWakeLock = async () => {
    if (perms?.wakeLockActive) {
      await backgroundManager.releaseWakeLock();
      flash('Wake Lock released');
    } else {
      const ok = await backgroundManager.requestWakeLock();
      flash(ok ? 'Keep-Awake enabled while studio is visible' : 'Wake Lock not supported in this browser');
    }
  };

  const handleRequestNotif = async () => {
    const res = await backgroundManager.requestNotifications();
    if (res === 'granted') {
      backgroundManager.sendNotification('JARSOW Studio Ready', 'Background alerts are now enabled.');
      flash('Notifications enabled');
    } else {
      flash(`Notification status: ${res}`);
    }
  };

  const handleSaveCheckpoint = async () => {
    const label = checkpointLabel.trim() || `Manual Save · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const saved = await createVaultCheckpoint(project, label);
    await saveProjectToVault(project);
    if (saved) {
      const now = Date.now();
      await saveBackgroundTask({
        id: `task_cp_${now}`,
        title: `Checkpoint: ${label}`,
        kind: 'checkpoint',
        status: 'completed',
        progress: 100,
        createdAt: now,
        updatedAt: now,
      });
    }
    setCheckpointLabel('');
    await refreshAll();
    flash(saved ? `Saved checkpoint "${label}"` : 'Could not save checkpoint');
  };

  const handleRestoreCheckpoint = (cp: MemoryCheckpoint) => {
    onRestoreProject(cp.snapshot);
    flash(`Restored "${cp.label}"`);
    onClose();
  };

  const handleDeleteCheckpoint = async (id: string) => {
    await deleteVaultCheckpoint(id);
    await refreshAll();
  };

  const handleExportBackup = async () => {
    const [cps, vaultChars, tasks] = await Promise.all([
      listVaultCheckpoints(),
      listCharactersFromVault<unknown>(),
      listBackgroundTasks(),
    ]);
    const chars = vaultChars.length > 0 ? vaultChars : loadCharactersLocal();
    const bundle = buildBackupBundle({
      activeProject: project,
      checkpoints: cps,
      characters: chars,
      tasks,
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jarsow_full_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Full studio backup exported (.json)');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then(async (raw) => {
      const parsed = parseBackupBundle(raw);
      if (!parsed) {
        flash('Invalid JARSOW backup file');
        return;
      }
      if (parsed.activeProject) {
        await saveProjectToVault(parsed.activeProject);
        onRestoreProject(parsed.activeProject);
      }
      if (parsed.characters.length > 0) {
        saveCharactersLocal(parsed.characters as ReturnType<typeof loadCharactersLocal>);
        for (const ch of parsed.characters as Array<{ id: string }>) {
          if (ch?.id) await saveCharacterToVault(ch);
        }
      }
      const restoredCps = await restoreBackupCheckpoints(parsed.checkpoints);
      const restoredTasks = await restoreBackupTasks(parsed.tasks);
      await refreshAll();
      flash(
        `Backup restored (${restoredCps} checkpoints, ${parsed.characters.length} characters, ${restoredTasks} tasks)`
      );
    }).catch(() => flash('Failed to read backup file'));
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
      <div className="w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[86vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/95">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center text-white">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Memory Vault & Background Permissions</h3>
              <p className="text-xs text-neutral-400">
                Long-term IndexedDB persistence · User-permission background controls · Offline app install
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {statusMsg && <span className="text-xs font-medium text-emerald-400">{statusMsg}</span>}
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Honest platform note */}
          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-300 leading-relaxed">
            <strong className="text-white">How “no-forgetting” long-term mode works:</strong> With your permission, JARSOW locks IndexedDB storage so browsers retain your projects, characters, and up to 40 checkpoints for months without clearing them, caches the studio offline, keeps your screen awake during long renders, and sends completion alerts. When your device sleeps or closes the tab, operating systems pause active scripts — JARSOW resumes cleanly from the last saved checkpoint the moment you reopen it.
          </div>

          {/* Permission Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className={`w-5 h-5 shrink-0 mt-0.5 ${storageEst.persisted ? 'text-emerald-400' : 'text-neutral-500'}`} />
                <div>
                  <div className="text-xs font-bold text-white">Permanent Storage (No Forgetting)</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    {formatStorageBytes(storageEst.usageBytes)} used
                    {storageEst.quotaBytes > 0 ? ` / ${formatStorageBytes(storageEst.quotaBytes)}` : ''}
                  </div>
                </div>
              </div>
              <button
                onClick={handleRequestPersist}
                disabled={storageEst.persisted}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 transition-colors ${
                  storageEst.persisted
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-white text-neutral-900 hover:bg-neutral-200'
                }`}
              >
                {storageEst.persisted ? 'Locked' : 'Grant'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Sun className={`w-5 h-5 shrink-0 mt-0.5 ${perms?.wakeLockActive ? 'text-amber-400' : 'text-neutral-500'}`} />
                <div>
                  <div className="text-xs font-bold text-white">Keep Awake During Renders</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    {perms?.wakeLockActive ? 'Active — prevents sleep while visible' : 'Allow screen wake lock when exporting'}
                  </div>
                </div>
              </div>
              <button
                onClick={handleToggleWakeLock}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 transition-colors ${
                  perms?.wakeLockActive
                    ? 'bg-amber-600/20 text-amber-200 border border-amber-500/40'
                    : 'bg-neutral-800 text-white hover:bg-neutral-700 border border-neutral-700'
                }`}
              >
                {perms?.wakeLockActive ? 'Turn Off' : 'Enable'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Bell className={`w-5 h-5 shrink-0 mt-0.5 ${perms?.notificationPermission === 'granted' ? 'text-sky-400' : 'text-neutral-500'}`} />
                <div>
                  <div className="text-xs font-bold text-white">Background Completion Alerts</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    Status: {perms?.notificationPermission || 'default'}
                  </div>
                </div>
              </div>
              <button
                onClick={handleRequestNotif}
                disabled={perms?.notificationPermission === 'granted' || perms?.notificationPermission === 'unsupported'}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 transition-colors ${
                  perms?.notificationPermission === 'granted'
                    ? 'bg-sky-600/20 text-sky-300 border border-sky-500/40'
                    : 'bg-neutral-800 text-white hover:bg-neutral-700 border border-neutral-700 disabled:opacity-50'
                }`}
              >
                {perms?.notificationPermission === 'granted' ? 'Allowed' : 'Allow'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Smartphone className={`w-5 h-5 shrink-0 mt-0.5 ${isInstalled ? 'text-emerald-400' : 'text-neutral-500'}`} />
                <div>
                  <div className="text-xs font-bold text-white">Offline Installed App (PWA)</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    {isInstalled
                      ? 'Installed standalone'
                      : perms?.serviceWorkerActive
                      ? 'Offline cache ready'
                      : 'Install for desktop/mobile app mode'}
                  </div>
                </div>
              </div>
              {!isInstalled && isInstallable && (
                <button
                  onClick={() => install()}
                  className="px-3 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg shrink-0"
                >
                  Install
                </button>
              )}
              {!isInstalled && !isInstallable && isIOS && (
                <button
                  onClick={() => setShowIOSGuide(true)}
                  className="px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 rounded-lg shrink-0"
                >
                  iOS Guide
                </button>
              )}
              {(isInstalled || (!isInstallable && !isIOS)) && (
                <span className="px-2.5 py-1 text-[11px] font-mono text-neutral-400 shrink-0">
                  {isInstalled ? 'Ready' : perms?.serviceWorkerActive ? 'Cached' : 'Browser'}
                </span>
              )}
            </div>
          </div>

          {showIOSGuide && (
            <div className="p-3 rounded-lg bg-indigo-950/60 border border-indigo-500/40 text-xs text-indigo-100 flex items-center justify-between gap-3">
              <span>On iPhone/iPad: tap Safari <strong>Share</strong> → <strong>Add to Home Screen</strong>.</span>
              <button onClick={() => setShowIOSGuide(false)} className="text-indigo-300 hover:text-white font-semibold">OK</button>
            </div>
          )}

          {/* Heartbeat + Full Backup Export/Import */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-neutral-950 border border-neutral-800">
            <div className="flex items-center gap-2 text-xs text-neutral-300">
              <Clock className="w-4 h-4 text-emerald-400" />
              <span>
                Last heartbeat:{' '}
                <strong className="font-mono text-white">
                  {perms?.lastHeartbeatAt
                    ? new Date(perms.lastHeartbeatAt).toLocaleTimeString()
                    : 'Starting...'}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportBackup}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Full Backup</span>
              </button>
              <label className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Restore Backup</span>
                <input type="file" accept="application/json" onChange={handleImportBackup} className="hidden" />
              </label>
            </div>
          </div>

          {/* Checkpoint History */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">Saved Timeline Checkpoints ({checkpoints.length}/40)</span>
              <div className="flex items-center gap-2">
                <input
                  value={checkpointLabel}
                  onChange={(e) => setCheckpointLabel(e.target.value)}
                  placeholder="Optional checkpoint note..."
                  className="px-2.5 py-1.5 text-xs bg-neutral-950 border border-neutral-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  onClick={handleSaveCheckpoint}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Checkpoint</span>
                </button>
              </div>
            </div>

            {checkpoints.length === 0 ? (
              <div className="p-5 text-center text-xs text-neutral-500 bg-neutral-950 rounded-xl border border-neutral-800">
                No checkpoints saved yet. Auto-save creates snapshots inside your permanent vault as you edit.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {checkpoints.map((cp) => (
                  <div
                    key={cp.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-neutral-950 border border-neutral-800"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{cp.label}</div>
                      <div className="text-[11px] text-neutral-500 font-mono">
                        {new Date(cp.createdAt).toLocaleString()} · {cp.projectName} · {cp.clipCount} clips · {cp.durationSec}s
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleRestoreCheckpoint(cp)}
                        className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-neutral-800 hover:bg-neutral-700 text-white rounded-md"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                      <button
                        onClick={() => handleDeleteCheckpoint(cp.id)}
                        className="p-1.5 text-neutral-500 hover:text-rose-400 rounded-md"
                        aria-label="Delete checkpoint"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Durable Task Log */}
          {tasks.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-white">Recent Vault &amp; Export History ({tasks.length})</div>
              <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                {tasks.slice(0, 8).map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="text-neutral-200 font-medium truncate block">{task.title}</span>
                      <span className="text-neutral-500 font-mono">
                        {new Date(task.updatedAt).toLocaleString()} · {task.status}
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        await deleteBackgroundTask(task.id);
                        await refreshAll();
                      }}
                      className="p-1 text-neutral-500 hover:text-rose-400 rounded"
                      aria-label={`Remove task ${task.title}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
