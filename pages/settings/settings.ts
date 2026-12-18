import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonItemDivider,
  IonList,
  ModalController,
} from '@ionic/angular';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { FriendsPage } from '../friends/friends';

@Component({
  selector: 'page-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CommonModule,
    FormsModule,
    IonContent,
    IonList,
    IonItem,
    IonItemDivider,
    IonInput,
    IonButton,
    IonIcon,
  ],
  templateUrl: 'settings.html',
  styleUrls: ['settings.css', '../../styles/sticky.css'],
})
export class SettingsPage implements OnInit {
  fahrplan: any = { baseUrl: '', version: '', timestamp: new Date() };
  friend_id: string = '';
  editUUID: boolean = false;

  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    public eventService: EventService
  ) {
    this.eventService.onSchedule.asObservable().subscribe((data) => {
      if (data && this.eventService.version) {
        this.fahrplan = {
          ...this.eventService.version,
          timestamp: new Date(this.eventService.version.timestamp),
        };
      }
    });
  }

  ngOnInit() {}

  onAddFriend() {
    this.favoriteService.addFriend(this.friend_id);
    this.friend_id = '';
  }

  onDeleteFriend(id) {
    this.favoriteService.removeFriend(id);
  }

  saveUUID() {
    localStorage.setItem('fpccc_uuid', this.favoriteService.uuid);
    this.favoriteService.clearFavorites();
    this.favoriteService.friends = [];
    this.favoriteService.load();
    this.editUUID = false;
  }

  openFriendsSchedule(f) {
    this.modalCtrl
      .create({
        component: FriendsPage,
        componentProps: { friendUuid: f },
      })
      .then((modal) => modal.present());
  }
}
