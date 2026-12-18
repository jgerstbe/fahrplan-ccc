import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bookmark,
  calendar,
  close,
  cloudOfflineOutline,
  cloudOutline,
  copyOutline,
  create,
  heart,
  linkOutline,
  list,
  personAddOutline,
  search,
  settings,
  shareOutline,
  shieldCheckmarkOutline,
  star,
  starOutline,
  trash,
  trashOutline,
  warningOutline,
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
      cloudOfflineOutline,
      cloudOutline,
      copyOutline,
      create,
      heart,
      linkOutline,
      list,
      personAddOutline,
      search,
      settings,
      shareOutline,
      shieldCheckmarkOutline,
      star,
      starOutline,
      trash,
      trashOutline,
      warningOutline,
    });
  }
}
