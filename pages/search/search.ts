import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
  ModalController,
  ViewDidEnter,
} from '@ionic/angular';
import { Subscription } from 'rxjs';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { EventDetailPage } from '../eventDetail/eventDetail';

@Component({
  selector: 'page-search',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CommonModule,
    FormsModule,
    IonContent,
    IonSearchbar,
    IonList,
    IonIcon,
    IonItem,
    IonLabel,
  ],
  templateUrl: 'search.html',
  styleUrls: ['../../styles/sticky.css'],
})
export class SearchPage implements OnInit, OnDestroy, ViewDidEnter {
  sessions = [];
  private scheduleSubscription?: Subscription;

  constructor(
    public modalCtrl: ModalController,
    public eventService: EventService,
    public favoriteService: FavoriteService
  ) {}

  ngOnInit() {
    this.scheduleSubscription = this.eventService.onSchedule
      .asObservable()
      .subscribe((data) => {
        if (data) {
          this.init();
        }
      });
  }

  ngOnDestroy() {
    this.scheduleSubscription?.unsubscribe();
  }

  ionViewDidEnter() {
    this.init();
  }

  init() {
    if (!(this.eventService && this.eventService.conference)) return;
    this.sessions = this.getAllSessionsFromConference(
      this.eventService.conference
    );
  }

  getAllSessionsFromConference(conference: any) {
    const sessions = [];
    for (let day of conference.days) {
      for (let room of Object.values(day.rooms)) {
        for (let session of room as any[]) {
          sessions.push(session);
        }
      }
    }

    return sessions;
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

  getItems(ev) {
    // Reset items back to all of the items
    this.init();

    // set val to the value of the ev target
    var val = ev.detail ? ev.detail.value : ev.target.value;

    // if the value is an empty string don't filter the items
    if (val && val.trim() != '') {
      this.sessions = this.sessions.filter((item) => {
        if (item.title.toLowerCase().indexOf(val.toLowerCase()) > -1)
          return true;
        if (
          this.getPersonsString(item.persons)
            .toLowerCase()
            .includes(val.toLowerCase())
        )
          return true;
        return false;
      });
    }
  }

  getPersonsString(persons: Array<{ public_name: string }>) {
    return persons.map((p) => p.public_name).join(', ');
  }
}
