import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { IonContent, IonIcon, IonItem, IonItemDivider, IonItemGroup, IonLabel, ModalController } from '@ionic/angular';
import { Subscription } from 'rxjs';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { Day } from '../../data/models';
import { EventDetailPage } from '../eventDetail/eventDetail';

@Component({
  selector: 'page-event',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CommonModule,
    IonContent,
    IonItemGroup,
    IonItemDivider,
    IonItem,
    IonIcon,
    IonLabel,
  ],
  templateUrl: 'event.html',
  styleUrls: ['../../styles/sticky.css'],
})
export class EventPage implements OnInit, OnDestroy {
  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    public eventService: EventService
  ) {}

  days: Day[] = [];
  tracks;
  private scheduleSubscription?: Subscription;

  ngOnInit() {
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
    this.tracks = this.eventService.tracks;
    this.days = [];
    if (!this.eventService.conference) {
      return;
    }
    this.eventService.conference.days.forEach((day, index) => {
      const parsedDay = new Day(
        day.index,
        day.date,
        day.day_start,
        day.day_end,
        day.rooms
      );
      this.days.push(parsedDay);
      if (index === this.eventService.conference.days.length - 1) {
        setTimeout(() => this.scrollToActiveDay(), 100);
      }
    });
  }

  scrollToActiveDay() {
    // mark active day if today is a congress day
    const today = new Date().getUTCDay();
    const isToday = this.days.filter((d) => d.date.getUTCDay() === today);
    const activeDay = isToday.length > 0 ? isToday[0].index - 1 : 0;
    const elem = document.querySelector('#day-' + activeDay);
    if (elem !== null) {
      elem.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
        inline: 'nearest',
      });
    }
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
