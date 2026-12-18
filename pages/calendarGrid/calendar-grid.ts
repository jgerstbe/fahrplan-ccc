import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { IonIcon, ModalController } from '@ionic/angular';
import { Subscription } from 'rxjs';

import { EventService } from '../../data/event.service';
import { FavoriteService } from '../../data/favorite.service';
import { Day } from '../../data/models';
import { EventDetailPage } from '../eventDetail/eventDetail';

const HOUR_H = 56;

type Filter = 'all' | 'mine' | 'friends';
type ViewMode = 'week' | 'day';

interface PlacedSession {
  room: any;
  top: number;
  height: number;
  left: number;
  width: number;
  color: string;
}

@Component({
  selector: 'page-calendar-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [CommonModule, IonIcon],
  templateUrl: 'calendar-grid.html',
  styleUrls: ['calendar-grid.css'],
})
export class CalendarGridComponent implements OnInit, OnDestroy {
  @ViewChild('calBody') calBody?: ElementRef<HTMLElement>;

  days: Day[] = [];
  columns: PlacedSession[][] = [];
  hours = Array.from({ length: 24 }, (_, i) => i);

  filter: Filter = 'all';
  viewMode: ViewMode = 'week';
  activeDay = 0;
  trackFilter = '';
  trackNames: string[] = [];

  readonly filterOptions: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All sessions' },
    { value: 'mine', label: 'Mine' },
    { value: 'friends', label: 'Mine + Friends' },
  ];

  private static readonly PREFS_KEY = 'fpccc_grid_prefs';
  private savedDay: number | null = null;
  private subscriptions: Subscription[] = [];

  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    private eventService: EventService
  ) {}

  ngOnInit() {
    const prefs = this.loadPrefs();
    if (prefs) {
      this.filter = prefs.filter ?? this.filter;
      this.viewMode = prefs.view ?? this.viewMode;
      this.savedDay = typeof prefs.day === 'number' ? prefs.day : null;
    }

    this.subscriptions.push(
      this.eventService.onSchedule.asObservable().subscribe((data) => {
        if (data) {
          this.parseSchedule();
        }
      }),
      // rebuild when favorites toggle so "mine" filters stay live
      this.favoriteService.favorites$.subscribe(() => this.rebuild())
    );
  }

  ngOnDestroy() {
    this.subscriptions.forEach((s) => s.unsubscribe());
  }

  get visibleDays(): Day[] {
    return this.viewMode === 'week'
      ? this.days
      : this.days.slice(this.activeDay, this.activeDay + 1);
  }

  setFilter(value: Filter) {
    this.filter = value;
    this.rebuild(true);
    this.savePrefs();
  }

  setView(value: ViewMode) {
    this.viewMode = value;
    this.rebuild(true);
    this.savePrefs();
  }

  setDay(index: number) {
    this.activeDay = index;
    this.rebuild(true);
    this.savePrefs();
  }

  private loadPrefs(): { filter?: Filter; view?: ViewMode; day?: number } | null {
    try {
      const raw = localStorage.getItem(CalendarGridComponent.PREFS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private savePrefs() {
    try {
      localStorage.setItem(
        CalendarGridComponent.PREFS_KEY,
        JSON.stringify({
          filter: this.filter,
          view: this.viewMode,
          day: this.activeDay,
        })
      );
    } catch {
      // private mode etc.: prefs just stay session-only
    }
  }

  onTrackChange(ev: any) {
    this.trackFilter = ev.target.value;
    this.rebuild(true);
  }

  private parseSchedule() {
    this.days = this.eventService.daysWithSessionsByTime;
    this.trackNames = Object.keys(this.eventService.tracks || {});

    if (this.savedDay !== null && this.savedDay < this.days.length) {
      this.activeDay = this.savedDay;
    } else {
      // mark active day if today is a congress day
      const today = new Date().toISOString().split('T')[0];
      const todayIndex = this.days.findIndex(
        (d) => d.date.toISOString().split('T')[0] === today
      );
      if (todayIndex >= 0) {
        this.activeDay = todayIndex;
      }
    }
    this.rebuild(true);
  }

  private keep(room: any): boolean {
    if (this.trackFilter && room.track !== this.trackFilter) {
      return false;
    }
    if (this.filter === 'all') {
      return true;
    }
    const mine = this.favoriteService.isFavorite(room.guid);
    if (this.filter === 'mine') {
      return mine;
    }
    return mine || !!this.favoriteService.friendsInSession(room.guid);
  }

  private rebuild(scroll = false) {
    this.columns = this.visibleDays.map((day) =>
      this.layoutDay(day.rooms.filter((room) => this.keep(room)))
    );
    if (scroll) {
      this.scrollToEarliest();
    }
  }

  private scrollToEarliest() {
    const tops = this.columns.flat().map((session) => session.top);
    if (!tops.length) {
      return;
    }
    const earliest = Math.min(...tops);
    setTimeout(() => {
      const body = this.calBody?.nativeElement;
      if (body) {
        body.scrollTop = Math.max(0, earliest - 8);
      }
    });
  }

  private minutes(time: string): number {
    const [h, m] = (time || '0:0').split(':');
    return Number(h) * 60 + Number(m);
  }

  /** Greedy lane assignment so parallel sessions sit side by side. */
  private layoutDay(rooms: any[]): PlacedSession[] {
    const items = rooms
      .map((room) => {
        const start = this.minutes(room.start);
        return { room, start, end: start + this.minutes(room.duration), lane: 0 };
      })
      .filter((s) => s.start < 24 * 60)
      .sort((a, b) => a.start - b.start || a.end - b.end);

    const out: PlacedSession[] = [];
    let cluster: typeof items = [];
    let clusterEnd = -1;

    const flush = () => {
      if (!cluster.length) {
        return;
      }
      const laneEnds: number[] = [];
      for (const item of cluster) {
        let lane = laneEnds.findIndex((end) => end <= item.start);
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(item.end);
        } else {
          laneEnds[lane] = item.end;
        }
        item.lane = lane;
      }
      const lanes = laneEnds.length;
      for (const item of cluster) {
        out.push({
          room: item.room,
          top: (item.start / 60) * HOUR_H,
          height: Math.max(
            ((Math.min(item.end, 24 * 60) - item.start) / 60) * HOUR_H - 2,
            22
          ),
          left: (item.lane / lanes) * 100,
          width: 100 / lanes,
          color: this.eventService.tracks[item.room.track] || '#64748b',
        });
      }
      cluster = [];
      clusterEnd = -1;
    };

    for (const item of items) {
      if (cluster.length && item.start >= clusterEnd) {
        flush();
      }
      cluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.end);
    }
    flush();
    return out;
  }

  slotStyle(s: PlacedSession) {
    return {
      top: s.top + 'px',
      height: s.height + 'px',
      left: s.left + '%',
      width: s.width + '%',
      borderLeftColor: s.color,
      backgroundColor: s.color + '1a',
    };
  }

  clickDetail(room) {
    this.modalCtrl
      .create({
        component: EventDetailPage,
        componentProps: { event: room },
        cssClass: 'app-modal',
      })
      .then((modal) => modal.present());
  }
}