/**
 * JARSOW Long-Running Background & Permission Manager
 *
 * Explicitly asks user permission before enabling:
 * 1. Persistent Storage (prevents browser auto-eviction across months).
 * 2. Screen Wake Lock (keeps screen/tab active during long renders).
 * 3. Notifications (alerts user when background checkpoints/exports finish).
 * 4. Service Worker Offline Shell (instant offline boot & heartbeat logging).
 */

import { setVaultHeartbeat } from './persistentMemory';

export interface BackgroundPermissionsState {
  storagePersisted: boolean;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  serviceWorkerActive: boolean;
  lastHeartbeatAt: number | null;
}

class BackgroundManager {
  private wakeLockSentinel: WakeLockSentinel | null = null;
  private swRegistration: ServiceWorkerRegistration | null = null;
  private heartbeatTimer: number | null = null;
  private lastHeartbeatAt: number | null = null;
  private listeners = new Set<(state: BackgroundPermissionsState) => void>();

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.wakeLockSentinel === null && this.wantedWakeLock) {
          this.requestWakeLock().catch(() => {});
        }
      });
    }
  }

  private wantedWakeLock = false;

  async registerServiceWorker(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return false;
    }
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      this.swRegistration = reg;
      this.startHeartbeat();
      await this.emit();
      return true;
    } catch {
      return false;
    }
  }

  startHeartbeat(intervalMs: number = 60_000): void {
    if (typeof window === 'undefined' || this.heartbeatTimer !== null) return;
    const beat = async () => {
      const now = Date.now();
      this.lastHeartbeatAt = now;
      await setVaultHeartbeat(now);
      await this.emit();
    };
    beat().catch(() => {});
    this.heartbeatTimer = window.setInterval(() => {
      beat().catch(() => {});
    }, intervalMs);
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  async requestPersistentStorage(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') {
      return false;
    }
    try {
      const granted = await navigator.storage.persist();
      await this.emit();
      return granted;
    } catch {
      return false;
    }
  }

  async requestWakeLock(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return false;
    }
    try {
      this.wantedWakeLock = true;
      const sentinel = await navigator.wakeLock.request('screen');
      this.wakeLockSentinel = sentinel;
      sentinel.addEventListener('release', () => {
        this.wakeLockSentinel = null;
        this.emit().catch(() => {});
      });
      await this.emit();
      return true;
    } catch {
      return false;
    }
  }

  async releaseWakeLock(): Promise<void> {
    this.wantedWakeLock = false;
    if (this.wakeLockSentinel) {
      try {
        await this.wakeLockSentinel.release();
      } catch {
        // Ignore already released
      }
      this.wakeLockSentinel = null;
    }
    await this.emit();
  }

  async requestNotifications(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof Notification === 'undefined') return 'unsupported';
    try {
      const perm = await Notification.requestPermission();
      await this.emit();
      return perm;
    } catch {
      return Notification.permission;
    }
  }

  sendNotification(title: string, body: string): boolean {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      return false;
    }
    try {
      if (this.swRegistration?.showNotification) {
        this.swRegistration.showNotification(title, { body, icon: '/pwa-192x192.png' }).catch(() => {});
      } else {
        new Notification(title, { body, icon: '/pwa-192x192.png' });
      }
      return true;
    } catch {
      return false;
    }
  }

  async getState(): Promise<BackgroundPermissionsState> {
    let storagePersisted = false;
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      try {
        storagePersisted = await navigator.storage.persisted();
      } catch {
        storagePersisted = false;
      }
    }

    const notificationPermission: NotificationPermission | 'unsupported' =
      typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';

    const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

    return {
      storagePersisted,
      wakeLockActive: this.wakeLockSentinel !== null,
      wakeLockSupported,
      notificationPermission,
      serviceWorkerActive: !!(this.swRegistration?.active || (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller)),
      lastHeartbeatAt: this.lastHeartbeatAt,
    };
  }

  subscribe(listener: (state: BackgroundPermissionsState) => void): () => void {
    this.listeners.add(listener);
    this.getState().then(listener).catch(() => {});
    return () => this.listeners.delete(listener);
  }

  private async emit(): Promise<void> {
    const state = await this.getState();
    this.listeners.forEach((l) => l(state));
  }
}

export const backgroundManager = new BackgroundManager();
