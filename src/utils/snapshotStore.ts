/**
 * snapshotStore.ts
 * Reliable In-Memory and IndexedDB Storage Cache for Document Screen Snapshots.
 * Eliminates LocalStorage 5MB quota limits and guarantees immediate delivery
 * to lazy-loaded components like ImageWizardSidebar.
 */

import { asyncGetCache, asyncPutCache } from './indexedDbStorage';

export interface SnapshotMetadata {
  id: string;
  timestamp: number;
  dataUrl: string;
  source: 'screen_capture' | 'milestone' | 'snip';
  width?: number;
  height?: number;
}

class SnapshotStore {
  private inMemorySnapshot: string | null = null;
  private pendingForWizard: string | null = null;
  private listeners: Set<(dataUrl: string) => void> = new Set();
  private isWizardMounted: boolean = false;

  constructor() {
    // Listen for Wizard Ready event if Image Wizard mounts
    if (typeof window !== 'undefined') {
      window.addEventListener('word_image_wizard_ready', () => {
        this.isWizardMounted = true;
        if (this.pendingForWizard) {
          const pending = this.pendingForWizard;
          this.pendingForWizard = null;
          this.notifyListeners(pending);
          window.dispatchEvent(
            new CustomEvent('word_image_wizard_load', { detail: { src: pending } })
          );
        }
      });
    }
  }

  /**
   * Save a snapshot into in-memory store and safe local/session storage cache
   */
  public setLatestSnapshot(dataUrl: string, source: 'screen_capture' | 'milestone' | 'snip' = 'screen_capture'): void {
    if (!dataUrl) return;

    this.inMemorySnapshot = dataUrl;
    this.pendingForWizard = dataUrl;

    // 1. Persist heavy base64 snapshot asynchronously in IndexedDB
    void asyncPutCache('word_doc_cached_snapshot', dataUrl);

    // 2. Store only lightweight metadata in sessionStorage & clean legacy localStorage entry
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          'word_doc_cached_snapshot_meta',
          JSON.stringify({ source, timestamp: Date.now(), bytes: dataUrl.length })
        );
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('word_doc_cached_snapshot');
      }
    } catch {}

    // 3. Notify all currently registered listeners
    this.notifyListeners(dataUrl);

    // 4. Broadcast CustomEvent immediately to guarantee delivery if ImageWizard is lazy-loading
    this.broadcastWithRetries(dataUrl);
  }

  /**
   * Retrieve latest snapshot from in-memory cache (hydrating asynchronously from IndexedDB if needed)
   */
  public getLatestSnapshot(): string | null {
    if (this.inMemorySnapshot) {
      return this.inMemorySnapshot;
    }

    void asyncGetCache<string>('word_doc_cached_snapshot').then((cached) => {
      if (cached && cached.length > 50 && !this.inMemorySnapshot) {
        this.inMemorySnapshot = cached;
        this.notifyListeners(cached);
      }
    });

    return null;
  }

  /**
   * Consume any pending snapshot waiting for Image Wizard mount
   */
  public consumePendingForWizard(): string | null {
    const pending = this.pendingForWizard || this.inMemorySnapshot || this.getLatestSnapshot();
    this.pendingForWizard = null;
    return pending;
  }

  /**
   * Subscribe to new snapshots
   */
  public subscribe(listener: (dataUrl: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Mark that Image Wizard is mounted and notify listeners
   */
  public markWizardReady(): void {
    this.isWizardMounted = true;
    if (this.pendingForWizard) {
      const pending = this.pendingForWizard;
      this.pendingForWizard = null;
      this.notifyListeners(pending);
    }
  }

  private notifyListeners(dataUrl: string): void {
    this.listeners.forEach((listener) => {
      try {
        listener(dataUrl);
      } catch (err) {
        console.error('Error in snapshot listener:', err);
      }
    });
  }

  /**
   * Broadcast CustomEvent cleanly once
   */
  private broadcastWithRetries(dataUrl: string): void {
    if (typeof window === 'undefined') return;

    window.dispatchEvent(
      new CustomEvent('word_image_wizard_load', { detail: { src: dataUrl } })
    );
  }
}

export const snapshotStore = new SnapshotStore();
