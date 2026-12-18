import { Routes } from '@angular/router';

import { AddFriendPage } from '../pages/addFriend/addFriend';
import { CalendarPage } from '../pages/calendar/calendar';
import { EventPage } from '../pages/event/event';
import { FavoritesPage } from '../pages/favorites/favorites';
import { SearchPage } from '../pages/search/search';
import { SettingsPage } from '../pages/settings/settings';
import { TabsPage } from '../pages/tabs/tabs';

export const routes: Routes = [
  { path: '', redirectTo: 'tabs', pathMatch: 'full' },
  { path: 'add-friend', component: AddFriendPage },
  {
    path: 'tabs',
    component: TabsPage,
    children: [
      { path: '', redirectTo: 'search', pathMatch: 'full' },
      { path: 'search', component: SearchPage },
      { path: 'calendar', component: CalendarPage },
      { path: 'events', component: EventPage },
      { path: 'favorites', component: FavoritesPage },
      { path: 'settings', component: SettingsPage },
    ],
  },
  { path: '**', redirectTo: 'tabs' },
];
