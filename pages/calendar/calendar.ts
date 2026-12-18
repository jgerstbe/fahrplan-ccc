import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import {
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';
import { Subscription } from 'rxjs';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { Day } from '../../data/models';
import { EventDetailPage } from '../eventDetail/eventDetail';
import { CalendarGridComponent } from '../calendarGrid/calendar-grid';

@Component({
  selector: 'page-calendar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CommonModule,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonList,
    IonItem,
    IonIcon,
    IonLabel,
    CalendarGridComponent,
  ],
  templateUrl: 'calendar.html',
  styleUrls: ['../../styles/sticky.css'],
})
export class CalendarPage implements OnInit, OnDestroy {
  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    public eventService: EventService
  ) {}

  days: Day[] = [];
  tracks;
  activeDay: number = 0;
  private scheduleSubscription?: Subscription;

  ngOnInit() {
    // subscribe to schedule update
    this.scheduleSubscription = this.eventService.onSchedule
      .asObservable()
      .subscribe((data) => {
        if (data) {
          this.parseSchedule();
        }
      });
  }

  ngOnDestroy() {
    this.scheduleSubscription?.unsubscribe();
  }

  parseSchedule() {
    this.days = this.eventService.daysWithSessionsByTime;
    this.tracks = this.eventService.tracks;

    // mark active day if today is a congress day
    const today = new Date().toISOString().split('T')[0];
    const isToday = this.days.filter(
      (d) => d.date.toISOString().split('T')[0] === today
    );
    console.log('activeDay is today', isToday.length > 0 ? true : false);
    this.activeDay = isToday.length > 0 ? isToday[0].index - 1 : this.activeDay;
  }

  onDayChange(ev: any) {
    this.activeDay = ev.detail.value;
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
