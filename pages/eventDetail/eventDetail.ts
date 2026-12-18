import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnInit } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonItemDivider,
  IonItemGroup,
  IonList,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { Event } from '../../data/models';

@Component({
  selector: 'page-eventDetail',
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
    IonFab,
    IonFabButton,
    IonList,
    IonItemGroup,
    IonItemDivider,
    IonItem,
    IonIcon,
  ],
  templateUrl: 'eventDetail.html',
  styleUrls: ['eventDetail.css'],
})
export class EventDetailPage implements OnInit {
  @Input() event: Event;
  keys: string[];
  tracks = {};
  videoWidth: number = 0;
  videoHeight: number = 0;
  persons: string = '';
  hasStream: boolean = false;

  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    public eventService: EventService
  ) {}

  ngOnInit() {
    if (!this.event) {
      return;
    }
    this.event.date = new Date(this.event.date);
    this.keys = Object.keys(this.event);
    this.tracks = this.eventService.tracks;
    this.persons = (this.event.persons || [])
      .map((obj) => obj.public_name)
      .join(', ');
    this.hasStream = this.checkForStream(this.event.room);
  }

  checkForStream(room: string) {
    const roomsWithStream = ['Saal 1', 'Saal ZIGZAG', 'Saal GLITCH'];
    const sessionIsLive = this.checkIfSessionIsLive(
      this.event.date,
      this.event.duration
    );
    const hasStream = sessionIsLive && roomsWithStream.includes(room);
    if (hasStream) this.calcPlayerSize();
    return hasStream;
  }

  checkIfSessionIsLive(start: Date, duration: string) {
    const now = new Date();
    const end = this.addDurationToDate(new Date(start.toISOString()), duration);
    const isLive = start <= now && now <= end;
    console.log('is session live', isLive);
    return isLive;
  }

  addDurationToDate(date: Date, duration: string) {
    // Split the duration into hours and minutes
    let parts = duration.split(':');
    let hours = parseInt(parts[0]);
    let minutes = parseInt(parts[1]);

    // Add the hours and minutes to the date
    date.setHours(date.getHours() + hours);
    date.setMinutes(date.getMinutes() + minutes + 15);

    return date;
  }

  calcPlayerSize() {
    if (!document.querySelector('#videoItem')) {
      return setTimeout(() => this.calcPlayerSize(), 500);
    }
    console.log(
      'videoItemGroup',
      (document.querySelector('#videoItemGroup') as HTMLElement).offsetWidth
    );
    this.videoWidth =
      (document.querySelector('#videoItem') as HTMLElement).offsetWidth - 30;
    this.videoHeight = this.videoWidth / 1.77;
    console.log('calcPlayerSize', this.videoWidth, this.videoHeight);
  }
}
