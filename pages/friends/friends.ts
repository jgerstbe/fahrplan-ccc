import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnInit } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonItemDivider,
  IonItemGroup,
  IonLabel,
  IonList,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { cloneDeep } from 'lodash';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { Day } from '../../data/models';
import { EventDetailPage } from '../eventDetail/eventDetail';

@Component({
  selector: 'page-friends',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonList,
    IonItemGroup,
    IonItemDivider,
    IonItem,
    IonIcon,
    IonLabel,
  ],
  templateUrl: 'friends.html',
  styleUrls: ['../../styles/sticky.css'],
})
export class FriendsPage implements OnInit {
  @Input() friendUuid: string;

  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    public eventService: EventService
  ) {}

  days: Day[] = [];
  tracks;
  friend: any;

  ngOnInit() {
    if (!this.friendUuid) {
      return;
    }
    this.favoriteService
      .loadFriendsFavorites(this.friendUuid)
      .subscribe((data: any) => {
        console.log('GOT FRIEND DATA', data);
        this.friend = data;
        this.init();
      });
  }

  init() {
    this.days = cloneDeep(this.eventService.daysWithSessionsByTime);
    this.tracks = this.eventService.tracks;

    // filter favs
    this.days.map((day) => {
      day.rooms = day.rooms.filter((room) => {
        if (this.friend.favorites.indexOf(room.guid) !== -1) {
          // enthalten
          return true;
        }
        return false;
      });
    });

    // mark active day if today is a congress day
    const today = new Date().getUTCDay();
    const isToday = this.days.filter((d) => d.date.getUTCDay() === today);
  }

  clickDetail(event) {
    this.presentEventDetailModal({ event: event });
  }

  presentEventDetailModal(data) {
    this.modalCtrl
      .create({
        component: EventDetailPage,
        componentProps: { event: data.event },
        cssClass: 'app-modal',
      })
      .then((modal) => modal.present());
  }
}
