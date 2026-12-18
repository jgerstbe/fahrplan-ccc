import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bookmark,
  calendar,
  close,
  create,
  heart,
  list,
  search,
  settings,
  star,
  starOutline,
  trash,
} from 'ionicons/icons';

@Component({
  selector: 'app-root',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonApp, IonRouterOutlet],
  templateUrl: 'app.html',
})
export class AppComponent {
  constructor() {
    addIcons({
      bookmark,
      calendar,
      close,
      create,
      heart,
      list,
      search,
      settings,
      star,
      starOutline,
      trash,
    });
  }
}
