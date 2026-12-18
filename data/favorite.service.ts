import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { concatMap, delay, tap, toArray } from 'rxjs/operators';
import { BehaviorSubject, Observable, from } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class FavoriteService {
  public readonly pantryId: string = 'c1f21fea-716a-4a6b-9264-2df69a51c666';
  private readonly pantryStorageUrl: string = 'https://getpantry.cloud/apiv1/pantry/' + this.pantryId + '/basket/';
  private readonly favLocator: string = 'fpccc_favorites_2026';
  private readonly favoritesSubject = new BehaviorSubject<string[]>([]);
  public readonly favorites$: Observable<string[]> =
    this.favoritesSubject.asObservable();
  public friends: string[] = [];
  public localFriends: Map<string, string> = new Map();
  public friendsNicks: Map<string, string> = new Map();
  public uuid: string = '';
  public nickname: string = '';

  constructor(private http: HttpClient) {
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
    const loadLocal = () => {
      const local = localStorage.getItem(this.favLocator);
      if (local === null) {
        return;
      }
      const favorites = JSON.parse(local);
      this.favoritesSubject.next(
        Array.isArray(favorites) ? favorites : []
      );
    };

    const uuid = localStorage.getItem('fpccc_uuid');
    if (uuid === null) {
      console.warn('HAD NO SYNC ACC');
      loadLocal();
      this.save();
      return;
    }

    this.uuid = uuid;
    this.http.get(this.pantryStorageUrl + uuid).subscribe(
      (data: any) => {
        console.log('LOAD', data);
        this.nickname = data.nickname ? data.nickname : 'Anon_' + uuid;
        this.favoritesSubject.next(
          data.favorites && data.favorites.length > 0
            ? data.favorites
            : []
        );
        this.friends =
          data.friends && data.friends.length > 0 ? data.friends : [];
        this.friendsNicks =
          data.friendsNicks && data.friendsNicks.length > 0
            ? new Map(data.friendsNicks)
            : new Map();
        // load friends data
        this.loadAllFriends().subscribe(
          (data) => {},
          (error) => console.error('loadAllFriends', error)
        );
      },
      (error) => {
        console.error('Could not load data.', error);
        loadLocal();
      }
    );
  }

  save() {
    const favorites = this.favoritesSubject.value;
    console.log('favorites', favorites);
    localStorage.setItem(this.favLocator, JSON.stringify(favorites));
    if (this.uuid) {
      localStorage.setItem('fpccc_uuid', this.uuid);
    }
    // save to api
    if (!favorites.length) return;
    const uuid =
      this.uuid && this.uuid.length > 0
        ? this.uuid
        : localStorage.getItem('fpccc_uuid') &&
          localStorage.getItem('fpccc_uuid').length > 0
        ? localStorage.getItem('fpccc_uuid')
        : null;
    const data = {
      nickname: this.nickname
        ? this.nickname
        : 'Anon' + (uuid ? '_' + uuid : ''),
      favorites: favorites,
      friends: this.friends,
      friendsNicks: this.friendsNicks,
    };
    if (uuid) {
      // this.http.put(this.jsonbox + 'basket/' + uuid, data).subscribe(
      //   (data) => console.log('SAVE', data),
      //   (error) => {
      //     console.error('Could not save data.', error);
      //     // try posting if it is an old user id
      //     this.createEntry(uuid, data);
      //   }
      // );
      this.createEntry(uuid, data);
    } else {
      this.createEntry(this.uid(), data);
    }
  }

  uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  createEntry(uuid: string, data: any) {
    fetch(this.pantryStorageUrl + uuid, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error('Network response was not ok');
        }
        return response.text();
      })
      .then((response) => {
        console.log('CREATE + SAVE', response);
        localStorage.setItem('fpccc_uuid', uuid);
        this.uuid = uuid;
        this.nickname = data && data.nickname;
      })
      .catch((error) => console.error('Could not save data.', error));
  }

  addFriend(uuid: string) {
    const index = this.friends.indexOf(uuid);
    if (index === -1) {
      this.friends.push(uuid);
      this.save();
      // set timeout because of api limits
      setTimeout(() => this.loadFriendsFavorites(uuid).subscribe(), 1100);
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

  loadFriendsFavorites(friendsUuid: string) {
    return this.http.get(this.pantryStorageUrl + friendsUuid).pipe(
      tap((friend: any) => {
        this.friendsNicks.set(friendsUuid, friend.nickname);
        this.localFriends.set(friendsUuid, friend);
      })
    );
  }

  // loadAllFriends() {
  //   const obs = this.friends.map((f: any) => this.loadFriendsFavorites(f));
  //   return forkJoin(obs);
  // }
  loadAllFriends() {
    // use delay because of api limits
    const obs = from(this.friends).pipe(
      concatMap((f) => this.loadFriendsFavorites(f).pipe(delay(1200)))
    );
    return obs.pipe(toArray());
  }

  friendsInSession(sessId: string) {
    let nameList = [];
    this.localFriends.forEach((friend: any) => {
      if (friend.favorites.indexOf(sessId) !== -1) {
        nameList.push(friend.nickname);
      }
    });
    return nameList.join(', ');
  }
}
