/**
 * JARSOW No-Forgetting Persistent Memory Vault
 *
 * Dual-layer durable storage backed by IndexedDB (gigabyte-scale browser persistence)
 * designed to retain projects, characters, checkpoints, and background queue state
 * across weeks and months without eviction (when paired with Persistent Storage permission).
 */

import { Project } from '../types/video';

export const VAULT_DB_NAME = 'jarsow_memory_vault_v1';
export const VAULT_DB_VERSION = 1;

export interface MemoryCheckpoint {
  id: string;
  projectId: string;
  projectName: string;
  label: string;
  createdAt: number;
  clipCount: number;
  durationSec: number;
  snapshot: Project;
}

export interface BackgroundQueueTask {
  id: string;
  title: string;
  kind: 'checkpoint' | 'batch_plan' | 'export_prep' | 'character_bible';
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed';
  progress: number; // 0..100
  createdAt: number;
  updatedAt: number;
  payload?: Record<string, unknown>;
  lastError?: string;
}

export interface VaultBackupBundle {
  schema: 'jarsow_vault_backup_v1';
  exportedAt: number;
  activeProject: Project | null;
  checkpoints: MemoryCheckpoint[];
  characters: unknown[];
  tasks: BackgroundQueueTask[];
}

export interface VaultStorageEstimate {
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  persisted: boolean;
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('checkpoints')) {
        const cp = db.createObjectStore('checkpoints', { keyPath: 'id' });
        cp.createIndex('by_created', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('characters')) {
        db.createObjectStore('characters', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('tasks')) {
        db.createObjectStore('tasks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB vault'));
  });
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openVaultDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error(`IndexedDB op failed on ${storeName}`));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error(`IndexedDB transaction failed on ${storeName}`));
        };
      })
  );
}

function txGetAll<T>(storeName: string): Promise<T[]> {
  return txPromise(storeName, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
}

const MAX_CHECKPOINTS = 40;

export async function saveProjectToVault(project: Project): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    const record = { ...project, isPlaying: false };
    await txPromise('projects', 'readwrite', (s) => s.put(record));
    await txPromise('meta', 'readwrite', (s) =>
      s.put({ key: 'last_active_project_id', value: project.id, updatedAt: Date.now() })
    );
    await txPromise('meta', 'readwrite', (s) =>
      s.put({ key: 'last_heartbeat_at', value: Date.now() })
    );
    return true;
  } catch {
    return false;
  }
}

export async function loadLatestProjectFromVault(): Promise<Project | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const meta = await txPromise<{ key: string; value: string } | undefined>(
      'meta',
      'readonly',
      (s) => s.get('last_active_project_id')
    );
    if (meta?.value) {
      const proj = await txPromise<Project | undefined>('projects', 'readonly', (s) =>
        s.get(meta.value)
      );
      if (proj) return { ...proj, isPlaying: false };
    }
    const all = await txGetAll<Project>('projects');
    return all.length > 0 ? { ...all[all.length - 1], isPlaying: false } : null;
  } catch {
    return null;
  }
}

export async function createVaultCheckpoint(
  project: Project,
  label: string = 'Auto Checkpoint',
  nowMs: number = Date.now()
): Promise<MemoryCheckpoint | null> {
  if (!isIndexedDbAvailable()) return null;
  const checkpoint: MemoryCheckpoint = {
    id: `cp_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: project.id,
    projectName: project.name,
    label,
    createdAt: nowMs,
    clipCount: project.videoClips.length + project.brollClips.length,
    durationSec: project.duration,
    snapshot: { ...project, isPlaying: false },
  };
  try {
    await txPromise('checkpoints', 'readwrite', (s) => s.put(checkpoint));
    // Prune oldest checkpoints beyond MAX_CHECKPOINTS to keep vault nimble over months
    const all = await listVaultCheckpoints();
    if (all.length > MAX_CHECKPOINTS) {
      const toRemove = all.slice(MAX_CHECKPOINTS);
      await Promise.all(
        toRemove.map((old) => txPromise('checkpoints', 'readwrite', (s) => s.delete(old.id)))
      );
    }
    return checkpoint;
  } catch {
    return null;
  }
}

export async function listVaultCheckpoints(): Promise<MemoryCheckpoint[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const all = await txGetAll<MemoryCheckpoint>('checkpoints');
    return all.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteVaultCheckpoint(id: string): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await txPromise('checkpoints', 'readwrite', (s) => s.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function saveCharacterToVault<T extends { id: string }>(character: T): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await txPromise('characters', 'readwrite', (s) => s.put(character));
    return true;
  } catch {
    return false;
  }
}

export async function listCharactersFromVault<T>(): Promise<T[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    return await txGetAll<T>('characters');
  } catch {
    return [];
  }
}

export async function deleteCharacterFromVault(id: string): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await txPromise('characters', 'readwrite', (s) => s.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function saveBackgroundTask(task: BackgroundQueueTask): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await txPromise('tasks', 'readwrite', (s) => s.put(task));
    return true;
  } catch {
    return false;
  }
}

export async function listBackgroundTasks(): Promise<BackgroundQueueTask[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const all = await txGetAll<BackgroundQueueTask>('tasks');
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function deleteBackgroundTask(id: string): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    await txPromise('tasks', 'readwrite', (s) => s.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function restoreBackupCheckpoints(
  checkpoints: MemoryCheckpoint[]
): Promise<number> {
  if (!isIndexedDbAvailable() || !Array.isArray(checkpoints) || checkpoints.length === 0) {
    return 0;
  }
  let count = 0;
  for (const cp of checkpoints.slice(0, MAX_CHECKPOINTS)) {
    if (!cp || typeof cp.id !== 'string' || !cp.snapshot) continue;
    try {
      await txPromise('checkpoints', 'readwrite', (s) => s.put(cp));
      count++;
    } catch {
      // Skip malformed entry cleanly
    }
  }
  return count;
}

export async function restoreBackupTasks(
  tasks: BackgroundQueueTask[]
): Promise<number> {
  if (!isIndexedDbAvailable() || !Array.isArray(tasks) || tasks.length === 0) {
    return 0;
  }
  let count = 0;
  for (const task of tasks.slice(0, 100)) {
    if (!task || typeof task.id !== 'string') continue;
    try {
      await txPromise('tasks', 'readwrite', (s) => s.put(task));
      count++;
    } catch {
      // Skip malformed entry cleanly
    }
  }
  return count;
}

export async function getVaultHeartbeat(): Promise<number | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const row = await txPromise<{ key: string; value: number } | undefined>(
      'meta',
      'readonly',
      (s) => s.get('last_heartbeat_at')
    );
    return typeof row?.value === 'number' ? row.value : null;
  } catch {
    return null;
  }
}

export async function setVaultHeartbeat(ts: number = Date.now()): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    await txPromise('meta', 'readwrite', (s) => s.put({ key: 'last_heartbeat_at', value: ts }));
  } catch {
    // Non-fatal
  }
}

/**
 * Pure backup builder & validator so backup export/import is unit-testable without IndexedDB.
 */
export function buildBackupBundle(input: {
  activeProject: Project | null;
  checkpoints: MemoryCheckpoint[];
  characters: unknown[];
  tasks: BackgroundQueueTask[];
  nowMs?: number;
}): VaultBackupBundle {
  return {
    schema: 'jarsow_vault_backup_v1',
    exportedAt: input.nowMs ?? Date.now(),
    activeProject: input.activeProject ? { ...input.activeProject, isPlaying: false } : null,
    checkpoints: input.checkpoints,
    characters: input.characters,
    tasks: input.tasks,
  };
}

export function parseBackupBundle(rawJson: string): VaultBackupBundle | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || parsed.schema !== 'jarsow_vault_backup_v1') return null;
    return {
      schema: 'jarsow_vault_backup_v1',
      exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : Date.now(),
      activeProject:
        parsed.activeProject && typeof parsed.activeProject === 'object'
          ? (parsed.activeProject as Project)
          : null,
      checkpoints: Array.isArray(parsed.checkpoints) ? (parsed.checkpoints as MemoryCheckpoint[]) : [],
      characters: Array.isArray(parsed.characters) ? parsed.characters : [],
      tasks: Array.isArray(parsed.tasks) ? (parsed.tasks as BackgroundQueueTask[]) : [],
    };
  } catch {
    return null;
  }
}

export async function getVaultStorageEstimate(): Promise<VaultStorageEstimate> {
  let persisted = false;
  let usageBytes = 0;
  let quotaBytes = 0;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        usageBytes = est.usage ?? 0;
        quotaBytes = est.quota ?? 0;
      }
    } catch {
      // Ignore unsupported browser quota APIs
    }
  }

  const usagePercent = quotaBytes > 0 ? Number(((usageBytes / quotaBytes) * 100).toFixed(2)) : 0;
  return { usageBytes, quotaBytes, usagePercent, persisted };
}

export function formatStorageBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
