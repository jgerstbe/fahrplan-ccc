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
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { Event } from '../../data/models';

const STREAM_URLS: Record<string, string> = {
  'Saal 1': 'https://streaming.media.ccc.de/40c3/embed/eins/hls/native',
  'Saal GLITCH': 'https://streaming.media.ccc.de/40c3/embed/glitch/hls/native',
  'Saal ZIGZAG': 'https://streaming.media.ccc.de/40c3/embed/zigzag/hls/native',
};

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
    IonIcon,
  ],
  templateUrl: 'eventDetail.html',
  styleUrls: ['eventDetail.css'],
})
export class EventDetailPage implements OnInit {
  @Input() event: Event;
  tracks = {};
  persons: any[] = [];
  eventEnd = '';
  hasStream = false;
  streamUrl: string | null = null;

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
    this.tracks = this.eventService.tracks;
    this.persons = this.event.persons || [];
    this.eventEnd = this.eventService.calcEnd(
      this.event.start,
      this.event.duration
    );
    this.hasStream = this.checkForStream(this.event.room);
  }

  checkForStream(room: string) {
    const streamUrl = STREAM_URLS[room];
    const sessionIsLive = this.checkIfSessionIsLive(
      this.event.date,
      this.event.duration
    );
    this.streamUrl =
      sessionIsLive && streamUrl && !this.event.do_not_stream ? streamUrl : null;
    return !!this.streamUrl;
  }

  checkIfSessionIsLive(start: Date, duration: string) {
    const now = new Date();
    const end = this.addDurationToDate(new Date(start.toISOString()), duration);
    return start <= now && now <= end;
  }

  addDurationToDate(date: Date, duration: string) {
    const parts = duration.split(':');
    date.setHours(date.getHours() + parseInt(parts[0]));
    date.setMinutes(date.getMinutes() + parseInt(parts[1]) + 15);
    return date;
  }
}
