import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, from } from 'rxjs';
import { catchError, concatMap, toArray } from 'rxjs/operators';

import {
  FirestoreClient,
  FirestoreRequestError,
  ProfileData,
} from './firestore-client.service';

export type SyncStatus = 'local' | 'loading' | 'synced' | 'error';

export function isValidSyncId(id: string): boolean {
  return /^[A-Za-z0-9_-]{8,64}$/.test((id || '').trim());
}

@Injectable({
  providedIn: 'root',
})
export class FavoriteService {
  private readonly favLocator = 'fpccc_favorites_2026';
  private readonly nicknameLocator = 'fpccc_nickname';
  private readonly friendsLocator = 'fpccc_friends';
  private readonly friendsNicksLocator = 'fpccc_friends_nicks';
  private readonly syncEnabledLocator = 'fpccc_sync_enabled';
  private readonly syncIdLocator = 'fpccc_sync_id';
  private readonly pendingSyncLocator = 'fpccc_pending_sync';
  private readonly saveDebounceMs = 800;
  private readonly friendsRefreshMs = 5 * 60 * 1000;

  private readonly favoritesSubject = new BehaviorSubject<string[]>([]);
  public readonly favorites$: Observable<string[]> =
    this.favoritesSubject.asObservable();

  public friends: string[] = [];
  public localFriends: Map<string, any> = new Map();
  public friendsNicks: Map<string, string> = new Map();
  public uuid = '';
  public nickname = '';
  public syncEnabled = false;
  public syncStatus: SyncStatus = 'local';
  public syncError = '';

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveInFlight = false;
  private resaveRequested = false;
  private saveVersion = 0;
  private accountGeneration = 0;
  private activeSave: Promise<void> | null = null;
  private friendsRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private friendsRefreshInFlight = false;

  constructor(private firestore: FirestoreClient) {
    this.load();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.refreshFriends();
        }
      });
    }
  }

  public isFavorite(guid): boolean {
    return !!(guid && this.favoritesSubject.value.includes(guid));
  }

  toggle(guid) {
    const favorites = [...this.favoritesSubject.value];
    const index = favorites.indexOf(guid);
    if (index !== -1) {
      favorites.splice(index, 1);
    } else {
      favorites.push(guid);
    }
    this.favoritesSubject.next(favorites);
    this.save();
  }

  clearFavorites() {
    this.favoritesSubject.next([]);
    this.persistLocal();
  }

  /**
   * Loads local data immediately. Remote data is only fetched when sync was
   * explicitly enabled in Settings.
   */
  private load() {
    this.loadLocal();

    const syncEnabled = localStorage.getItem(this.syncEnabledLocator) === '1';
    const syncId = (localStorage.getItem(this.syncIdLocator) || '').trim();

    if (!syncEnabled || !syncId || !isValidSyncId(syncId)) {
      this.syncEnabled = false;
      this.uuid = '';
      this.syncStatus = 'local';
      this.syncError = '';
      if (syncEnabled && (!syncId || !isValidSyncId(syncId))) {
        localStorage.removeItem(this.syncEnabledLocator);
      }
      // Old Pantry pending flags must not trigger any upload in local mode.
      localStorage.removeItem(this.pendingSyncLocator);
      return;
    }

    this.syncEnabled = true;
    this.uuid = syncId;
    this.syncStatus = 'loading';
    this.startFriendsRefresh();
    const generation = this.accountGeneration;
    void this.loadRemote(generation);
  }

  private loadLocal() {
    const favorites = this.readJson(this.favLocator, []);
    this.favoritesSubject.next(
      Array.isArray(favorites)
        ? favorites.filter((item) => typeof item === 'string')
        : []
    );

    this.nickname = localStorage.getItem(this.nicknameLocator) || '';

    const friends = this.readJson(this.friendsLocator, []);
    this.friends = Array.isArray(friends)
      ? friends.filter((item) => typeof item === 'string')
      : [];

    const nicks = this.readJson(this.friendsNicksLocator, {});
    this.friendsNicks = new Map<string, string>();
    if (nicks && typeof nicks === 'object' && !Array.isArray(nicks)) {
      Object.entries(nicks).forEach(([id, nickname]) => {
        if (typeof nickname === 'string') {
          this.friendsNicks.set(id, nickname);
        }
      });
    }
  }

  private readJson(key: string, fallback: any): any {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  private persistLocal() {
    localStorage.setItem(
      this.favLocator,
      JSON.stringify([...this.favoritesSubject.value])
    );
    localStorage.setItem(this.nicknameLocator, this.nickname || '');
    localStorage.setItem(this.friendsLocator, JSON.stringify(this.friends));
    localStorage.setItem(
      this.friendsNicksLocator,
      JSON.stringify(Object.fromEntries(this.friendsNicks.entries()))
    );
  }

  private currentProfile(): ProfileData {
    return {
      nickname: this.nickname || '',
      favorites: [...this.favoritesSubject.value],
      friends: [...this.friends],
      friendsNicks: Object.fromEntries(this.friendsNicks.entries()),
      version: 1,
    };
  }

  private applyRemote(remote: ProfileData) {
    this.localFriends.clear();
    this.favoritesSubject.next([...new Set(remote.favorites || [])]);
    this.nickname = remote.nickname || '';
    this.friends = [...new Set(remote.friends || [])];
    this.friendsNicks = new Map(
      Object.entries(remote.friendsNicks || {}).filter(
        ([, nickname]) => typeof nickname === 'string'
      ) as [string, string][]
    );
  }

  /**
   * Merge remote data with pending local state when local has unsynced
   * changes. Local favorites/nickname win so local removals are not
   * resurrected; friends and friend nicknames are unioned.
   */
  private applyRemoteMerged(
    remote: ProfileData,
    includeRemoteFavorites = false
  ) {
    this.localFriends.clear();
    const remoteNicks = Object.entries(remote.friendsNicks || {}).filter(
      ([, nickname]) => typeof nickname === 'string'
    ) as [string, string][];
    const mergedNicks = new Map<string, string>(remoteNicks);
    this.friendsNicks.forEach((nickname, id) =>
      mergedNicks.set(id, nickname)
    );
    this.friendsNicks = mergedNicks;
    this.friends = Array.from(new Set([...(remote.friends || []), ...this.friends]));
    if (!this.nickname.trim() && remote.nickname) {
      this.nickname = remote.nickname;
    }
    if (includeRemoteFavorites) {
      this.favoritesSubject.next(
        Array.from(
          new Set([...this.favoritesSubject.value, ...(remote.favorites || [])])
        )
      );
    }
    // otherwise favorites stay as local pending state (local removals win)
  }

  private async loadRemote(generation: number) {
    try {
      const remote = await this.firestore.getProfile(this.uuid);
      if (generation !== this.accountGeneration) {
        return;
      }

      if (remote) {
        const pending = this.hasPendingSync();
        if (pending) {
          this.applyRemoteMerged(remote);
        } else {
          this.applyRemote(remote);
        }
        this.persistLocal();
        this.syncStatus = 'synced';
        this.syncError = '';
        if (pending) {
          this.save();
        }
      } else {
        // The local profile is the source of truth for a fresh sync ID.
        this.ensureNickname();
        this.persistLocal();
        this.setPendingSync();
        this.saveVersion++;
        await this.flushSave();
      }

      if (generation !== this.accountGeneration) {
        return;
      }
      this.loadAllFriends().subscribe({
        error: (error) => console.error('loadAllFriends', error),
      });
    } catch (error) {
      if (generation !== this.accountGeneration) {
        return;
      }
      console.error('Could not load sync profile.', error);
      this.syncStatus = 'error';
      this.syncError = this.errorMessage(error);
    }
  }

  private ensureNickname() {
    if (!this.nickname || !this.nickname.trim()) {
      this.nickname = 'Anon_' + this.uuid.slice(0, 12);
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof FirestoreRequestError || error instanceof Error) {
      return error.message;
    }
    return String(error);
  }

  /**
   * Activates opt-in sync. Until this is called, nothing is sent to Firebase.
   * Pass an existing sync ID to connect to an already existing public profile;
   * otherwise a new ID is generated (or a stored legacy ID is reused).
   */
  async enableSync(existingId?: string): Promise<void> {
    if (this.syncEnabled && this.uuid) {
      return;
    }
    if (!this.firestore.isConfigured()) {
      throw new Error(
        'Firebase is not configured. Add the Firebase web app config to app/environments/firebase.config.ts.'
      );
    }

    const requestedId = (existingId || '').trim();
    if (requestedId && !isValidSyncId(requestedId)) {
      throw new Error(
        'Invalid sync ID. It must be 8-64 characters using letters, numbers, - or _.'
      );
    }

    const generation = ++this.accountGeneration;
    this.cancelScheduledSave();
    // Reuse the previous Pantry UUID as the Firestore profile ID when present,
    // so existing shared IDs stay valid after the storage switch.
    const storedId = (
      localStorage.getItem(this.syncIdLocator) ||
      localStorage.getItem('fpccc_uuid') ||
      ''
    ).trim();
    const syncId =
      requestedId || (storedId && isValidSyncId(storedId) ? storedId : this.uid());

    // Fetch remote first: if Firebase is unreachable or Firestore is not set
    // up yet, leave the app in local-only mode without changing state.
    const remote = await this.firestore.getProfile(syncId);
    if (generation !== this.accountGeneration) {
      return;
    }
    if (requestedId && !remote) {
      throw new Error('No public profile was found for this sync ID.');
    }

    localStorage.setItem(this.syncIdLocator, syncId);
    localStorage.setItem(this.syncEnabledLocator, '1');
    this.syncEnabled = true;
    this.uuid = syncId;
    this.clearPendingSync();
    this.startFriendsRefresh();

    if (remote) {
      this.applyRemoteMerged(remote, true);
      this.persistLocal();
      this.syncStatus = 'synced';
      this.syncError = '';
      this.save();
    } else {
      this.ensureNickname();
      this.persistLocal();
      this.syncStatus = 'loading';
      this.syncError = '';
      this.setPendingSync();
      this.saveVersion++;
      await this.flushSave();
    }

    if (generation === this.accountGeneration) {
      this.loadAllFriends().subscribe({
        error: (error) => console.error('loadAllFriends', error),
      });
    }
  }

  async deleteRemoteAccount(): Promise<void> {
    if (!this.syncEnabled || !this.uuid) {
      this.switchToLocalOnly();
      return;
    }

    const idToDelete = this.uuid;
    const generation = ++this.accountGeneration;
    this.cancelScheduledSave();
    this.resaveRequested = false;

    // Let an in-flight save finish first, then delete, so a late save cannot
    // recreate the profile after deletion.
    if (this.activeSave) {
      try {
        await this.activeSave;
      } catch {
        // ignore; deletion below reports the real result
      }
    }

    if (generation !== this.accountGeneration) {
      throw new Error('Another sync operation was started simultaneously.');
    }

    try {
      await this.firestore.deleteProfile(idToDelete);
    } catch (error) {
      this.syncStatus = 'error';
      this.syncError = this.errorMessage(error);
      throw error;
    }

    if (generation !== this.accountGeneration) {
      return;
    }
    this.switchToLocalOnly();
  }

  private switchToLocalOnly() {
    this.cancelScheduledSave();
    this.stopFriendsRefresh();
    this.syncEnabled = false;
    this.uuid = '';
    this.syncStatus = 'local';
    this.syncError = '';
    this.resaveRequested = false;
    this.localFriends.clear();
    localStorage.removeItem(this.syncEnabledLocator);
    localStorage.removeItem(this.syncIdLocator);
    localStorage.removeItem('fpccc_uuid');
    localStorage.removeItem(this.pendingSyncLocator);
    this.persistLocal();
  }

  /**
   * Switches the active public profile to another existing sync ID. Used to
   * connect a second device to an existing profile.
   */
  async switchAccount(newId: string): Promise<void> {
    const id = (newId || '').trim();
    if (!this.syncEnabled || !this.uuid) {
      throw new Error('Activate sync in Settings first.');
    }
    if (!isValidSyncId(id)) {
      throw new Error(
        'Invalid sync ID. It must be 8-64 characters using letters, numbers, - or _.'
      );
    }
    if (id === this.uuid) {
      return;
    }

    const generation = ++this.accountGeneration;
    this.cancelScheduledSave();
    if (this.activeSave) {
      try {
        await this.activeSave;
      } catch {
        // ignore
      }
    }
    if (generation !== this.accountGeneration) {
      return;
    }

    const remote = await this.firestore.getProfile(id);
    if (generation !== this.accountGeneration) {
      return;
    }
    if (!remote) {
      throw new Error('No public profile was found for this sync ID.');
    }

    localStorage.setItem(this.syncIdLocator, id);
    this.uuid = id;
    this.applyRemote(remote);
    this.persistLocal();
    this.clearPendingSync();
    this.syncStatus = 'synced';
    this.syncError = '';
    this.localFriends.clear();
    this.startFriendsRefresh();
    this.loadAllFriends().subscribe({
      error: (error) => console.error('loadAllFriends', error),
    });
  }

  private startFriendsRefresh() {
    this.stopFriendsRefresh();
    this.friendsRefreshTimer = setInterval(
      () => this.refreshFriends(),
      this.friendsRefreshMs
    );
  }

  private stopFriendsRefresh() {
    if (this.friendsRefreshTimer !== null) {
      clearInterval(this.friendsRefreshTimer);
      this.friendsRefreshTimer = null;
    }
  }

  private refreshFriends() {
    if (
      !this.syncEnabled ||
      this.friendsRefreshInFlight ||
      this.friends.length === 0
    ) {
      return;
    }
    this.friendsRefreshInFlight = true;
    this.loadAllFriends().subscribe({
      next: () => {
        this.friendsRefreshInFlight = false;
      },
      error: (error) => {
        this.friendsRefreshInFlight = false;
        console.warn('Could not refresh friends', error);
      },
    });
  }

  save() {
    this.persistLocal();

    if (!this.syncEnabled || !this.uuid) {
      return;
    }

    this.setPendingSync();
    this.saveVersion++;
    this.scheduleSave();
  }

  private hasPendingSync(): boolean {
    return localStorage.getItem(this.pendingSyncLocator) === '1';
  }

  private setPendingSync() {
    localStorage.setItem(this.pendingSyncLocator, '1');
  }

  private clearPendingSync() {
    localStorage.removeItem(this.pendingSyncLocator);
  }

  private cancelScheduledSave() {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  private scheduleSave(delay = this.saveDebounceMs) {
    this.cancelScheduledSave();
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushSave();
    }, delay);
  }

  private async flushSave(): Promise<void> {
    if (this.saveInFlight) {
      this.resaveRequested = true;
      return;
    }

    if (!this.syncEnabled || !this.uuid) {
      this.clearPendingSync();
      return;
    }

    const generation = this.accountGeneration;
    const syncId = this.uuid;
    const sentVersion = this.saveVersion;
    const profile = this.currentProfile();

    this.saveInFlight = true;
    let succeeded = false;
    const run = (async () => {
      try {
        await this.firestore.saveProfile(syncId, profile);
        succeeded = true;
        if (generation === this.accountGeneration) {
          this.syncStatus = 'synced';
          this.syncError = '';
        }
      } catch (error) {
        console.error('Could not save profile.', error);
        if (generation === this.accountGeneration) {
          this.syncStatus = 'error';
          this.syncError = this.errorMessage(error);
        }
      }
    })();
    this.activeSave = run;
    await run;
    if (this.activeSave === run) {
      this.activeSave = null;
    }
    this.saveInFlight = false;

    if (generation !== this.accountGeneration) {
      return;
    }

    const changedDuringSave =
      this.saveVersion !== sentVersion || this.resaveRequested;
    this.resaveRequested = false;

    if (succeeded && !changedDuringSave) {
      this.clearPendingSync();
    } else if (changedDuringSave && this.syncEnabled) {
      this.scheduleSave();
    }
  }

  uid() {
    const bytes = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join(
      ''
    );
  }

  async lookupProfile(id: string): Promise<ProfileData | null> {
    if (!this.syncEnabled) {
      throw new Error(
        'Sync is turned off. Enable sync in Settings before adding friends.'
      );
    }
    const cleanId = (id || '').trim();
    if (!isValidSyncId(cleanId)) {
      throw new Error(
        'Invalid friend ID. It must be 8-64 characters using letters, numbers, - or _.'
      );
    }
    return this.firestore.getProfile(cleanId);
  }

  addFriend(uuid: string, nickname?: string) {
    const id = (uuid || '').trim();
    if (!id) {
      return;
    }
    const index = this.friends.indexOf(id);
    if (index === -1) {
      this.friends.push(id);
    }
    if (nickname) {
      this.friendsNicks.set(id, nickname);
    }
    this.save();
    this.loadFriendsFavorites(id).subscribe({
      error: (error) => console.error('Could not load friend data.', error),
    });
  }

  removeFriend(uuid: string) {
    const index = this.friends.indexOf(uuid);
    if (index !== -1) {
      this.friends.splice(index, 1);
    }
    this.friendsNicks.delete(uuid);
    this.localFriends.delete(uuid);
    this.save();
  }

  loadFriendsFavorites(friendsUuid: string): Observable<any> {
    return from(
      (async () => {
        if (!this.syncEnabled) {
          throw new Error('Sync is turned off.');
        }
        const friend = await this.firestore.getProfile(friendsUuid);
        if (!friend) {
          throw new Error('Friend profile not found.');
        }
        if (friend.nickname) {
          this.friendsNicks.set(friendsUuid, friend.nickname);
        }
        this.localFriends.set(friendsUuid, friend);
        this.persistLocal();
        return friend;
      })()
    );
  }

  loadAllFriends() {
    const ids = [...this.friends];
    if (!this.syncEnabled || ids.length === 0) {
      return from(Promise.resolve([])).pipe(toArray());
    }
    return from(ids).pipe(
      concatMap((friendId) =>
        this.loadFriendsFavorites(friendId).pipe(
          catchError((error) => {
            console.warn('Could not load friend profile', friendId, error);
            return from([null]);
          })
        )
      ),
      toArray()
    );
  }

  friendsInSessionList(sessId: string): string[] {
    const names: string[] = [];
    this.localFriends.forEach((friend: any, friendId: string) => {
      if (
        Array.isArray(friend?.favorites) &&
        friend.favorites.indexOf(sessId) !== -1
      ) {
        const name = (friend.nickname || this.friendsNicks.get(friendId) || '').trim();
        if (name) {
          names.push(name);
        }
      }
    });
    return Array.from(new Set(names));
  }

  friendsInSession(sessId: string) {
    return this.friendsInSessionList(sessId).join(', ');
  }
}
