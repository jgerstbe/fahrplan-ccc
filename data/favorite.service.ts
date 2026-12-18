import { Injectable } from '@angular/core';
import { concatMap, toArray } from 'rxjs/operators';
import { BehaviorSubject, Observable, from } from 'rxjs';
import {
  PANTRY_ID,
  PantryClient,
  PantryPriority,
} from './pantry-client.service';

@Injectable({
  providedIn: 'root',
})
export class FavoriteService {
  public readonly pantryId: string = PANTRY_ID;
  private readonly favLocator: string = 'fpccc_favorites_2026';
  private readonly pendingSyncLocator: string = 'fpccc_pending_sync';
  private readonly saveDebounceMs = 800;
  private readonly favoritesSubject = new BehaviorSubject<string[]>([]);
  public readonly favorites$: Observable<string[]> =
    this.favoritesSubject.asObservable();
  public friends: string[] = [];
  public localFriends: Map<string, any> = new Map();
  public friendsNicks: Map<string, string> = new Map();
  public uuid: string = '';
  public nickname: string = '';

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveInFlight = false;
  private resaveRequested = false;
  private saveVersion = 0;
  private accountGeneration = 0;
  private pendingUuid: string | null = null;

  constructor(private pantry: PantryClient) {
    this.load();
  }

  public isFavorite(guid): boolean {
    return !!(guid && this.favoritesSubject.value.includes(guid));
  }

  toggle(guid) {
    const favorites = [...this.favoritesSubject.value];
    const index = favorites.indexOf(guid);
    console.log(guid + ' is ' + index);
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
  }

  load() {
    const generation = this.accountGeneration;
    const loadLocal = (): boolean => {
      const local = localStorage.getItem(this.favLocator);
      if (local === null) {
        return false;
      }
      try {
        const favorites = JSON.parse(local);
        this.favoritesSubject.next(
          Array.isArray(favorites) ? favorites : []
        );
        return true;
      } catch {
        return false;
      }
    };

    const uuid = localStorage.getItem('fpccc_uuid');
    if (uuid === null) {
      console.warn('HAD NO SYNC ACC');
      loadLocal();
      this.save();
      return;
    }

    this.uuid = uuid;
    const pendingSync = this.hasPendingSync();
    const loadedLocalPending = pendingSync && loadLocal();
    if (pendingSync && !loadedLocalPending) {
      this.clearPendingSync();
    }

    this.pantry.getBasket(uuid, PantryPriority.NORMAL).then(
      (data: any) => {
        if (generation !== this.accountGeneration) {
          return;
        }
        console.log('LOAD', data);
        this.nickname = data.nickname ? data.nickname : 'Anon_' + uuid;
        this.friends =
          data.friends && data.friends.length > 0 ? data.friends : [];
        this.friendsNicks =
          data.friendsNicks && data.friendsNicks.length > 0
            ? new Map(data.friendsNicks)
            : new Map();

        if (loadedLocalPending || this.hasPendingSync()) {
          this.save();
        } else {
          const favorites =
            data.favorites && data.favorites.length > 0
              ? data.favorites
              : [];
          this.favoritesSubject.next(favorites);
          this.persistLocal(favorites);
          this.clearPendingSync();
        }

        // load friends data
        this.loadAllFriends().subscribe(
          (data) => {},
          (error) => console.error('loadAllFriends', error)
        );
      },
      (error) => {
        if (generation !== this.accountGeneration) {
          return;
        }
        console.error('Could not load data.', error);
        loadLocal();
        if (this.hasPendingSync()) {
          this.save();
        }
      }
    );
  }

  save() {
    const favorites = [...this.favoritesSubject.value];
    console.log('favorites', favorites);
    this.persistLocal(favorites);

    const hasUuid = !!(this.uuid || localStorage.getItem('fpccc_uuid'));
    if (!favorites.length && !hasUuid) {
      this.pendingUuid = null;
      this.clearPendingSync();
      this.cancelScheduledSave();
      return;
    }

    this.setPendingSync();
    this.saveVersion++;
    this.scheduleSave();
  }

  switchAccount() {
    this.cancelScheduledSave();
    this.accountGeneration++;
    this.pendingUuid = null;
    this.resaveRequested = false;
    this.saveVersion = 0;
    this.clearFavorites();
    this.persistLocal([]);
    this.clearPendingSync();
    this.friends = [];
    this.friendsNicks = new Map();
    this.localFriends.clear();
    this.nickname = '';
    this.uuid = '';
    this.load();
  }

  private persistLocal(favorites: string[]) {
    localStorage.setItem(this.favLocator, JSON.stringify(favorites));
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

  private async flushSave() {
    if (this.saveInFlight) {
      this.resaveRequested = true;
      return;
    }

    const generation = this.accountGeneration;
    const favorites = [...this.favoritesSubject.value];
    const storedUuid = localStorage.getItem('fpccc_uuid');
    const existingUuid = this.uuid || storedUuid;

    if (!favorites.length && !existingUuid) {
      this.pendingUuid = null;
      this.clearPendingSync();
      return;
    }

    const isNewUuid = !existingUuid;
    const uuid = existingUuid || (this.pendingUuid ??= this.uid());
    const sentVersion = this.saveVersion;
    const data = {
      nickname: this.nickname
        ? this.nickname
        : 'Anon' + (existingUuid ? '_' + existingUuid : ''),
      favorites: favorites,
      friends: this.friends,
      friendsNicks: Array.from(this.friendsNicks.entries()),
    };

    this.saveInFlight = true;
    let succeeded = false;
    try {
      await this.pantry.saveBasket(uuid, data, PantryPriority.HIGH);
      succeeded = true;
      if (generation === this.accountGeneration) {
        if (isNewUuid) {
          this.pendingUuid = null;
          localStorage.setItem('fpccc_uuid', uuid);
          this.uuid = uuid;
        }
        this.nickname = data.nickname;
        this.persistLocal(favorites);
      }
    } catch (error) {
      console.error('Could not save data.', error);
    } finally {
      this.saveInFlight = false;
    }

    if (generation !== this.accountGeneration) {
      return;
    }

    const changedDuringSave =
      this.saveVersion !== sentVersion || this.resaveRequested;
    this.resaveRequested = false;

    if (succeeded && !changedDuringSave) {
      this.clearPendingSync();
    } else if (changedDuringSave) {
      this.scheduleSave();
    }
  }

  uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  addFriend(uuid: string) {
    const index = this.friends.indexOf(uuid);
    if (index === -1) {
      this.friends.push(uuid);
      this.save();
      this.loadFriendsFavorites(uuid).subscribe({
        error: (error) => console.error('Could not load friend data.', error),
      });
    }
  }

  removeFriend(uuid: string) {
    const index = this.friends.indexOf(uuid);
    if (index !== -1) {
      this.friends.splice(index, 1);
      this.save();
    }
    this.localFriends.delete(uuid);
  }

  loadFriendsFavorites(friendsUuid: string): Observable<any> {
    return from(
      this.pantry
        .getBasket(friendsUuid, PantryPriority.LOW)
        .then((friend: any) => {
          this.friendsNicks.set(friendsUuid, friend.nickname);
          this.localFriends.set(friendsUuid, friend);
          return friend;
        })
    );
  }

  loadAllFriends() {
    const obs = from(this.friends).pipe(
      concatMap((f) => this.loadFriendsFavorites(f))
    );
    return obs.pipe(toArray());
  }

  friendsInSession(sessId: string) {
    let nameList = [];
    this.localFriends.forEach((friend: any) => {
      if (
        Array.isArray(friend.favorites) &&
        friend.favorites.indexOf(sessId) !== -1
      ) {
        nameList.push(friend.nickname);
      }
    });
    return nameList.join(', ');
  }
}
