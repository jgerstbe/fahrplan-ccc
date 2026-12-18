import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  Input,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
} from '@ionic/angular';

import { FavoriteService, isValidSyncId } from '../../data/favorite.service';
import { ProfileData } from '../../data/firestore-client.service';

@Component({
  selector: 'page-add-friend',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [CommonModule, IonContent],
  template: '<ion-content class="invite-host" [scrollY]="false"></ion-content>',
  styleUrls: ['addFriend.css'],
})
export class AddFriendPage implements AfterViewInit {
  private presented = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private modalCtrl: ModalController
  ) {}

  ngAfterViewInit() {
    if (this.presented) {
      return;
    }
    this.presented = true;
    const id = (this.route.snapshot.queryParamMap.get('id') || '').trim();
    // Let the router finish rendering before presenting the modal.
    setTimeout(() => void this.presentModal(id), 0);
  }

  private async presentModal(friendId: string) {
    const modal = await this.modalCtrl.create({
      component: AddFriendModal,
      componentProps: { friendId },
      cssClass: 'app-modal',
      backdropDismiss: false,
    });
    await modal.present();
    await modal.onDidDismiss();
    await this.router.navigate(['/tabs/settings'], { replaceUrl: true });
  }
}

@Component({
  selector: 'page-add-friend-modal',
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
    IonIcon,
    IonSpinner,
  ],
  templateUrl: 'addFriendModal.html',
  styleUrls: ['addFriend.css'],
})
export class AddFriendModal implements OnInit {
  @Input() friendId = '';

  state: 'loading' | 'confirm' | 'not-found' | 'error' | 'disabled' = 'loading';
  profile: ProfileData | null = null;
  errorMessage = '';

  constructor(
    private modalCtrl: ModalController,
    private toastCtrl: ToastController,
    public favoriteService: FavoriteService
  ) {}

  ngOnInit() {
    void this.resolveFriend();
  }

  private async resolveFriend() {
    const id = (this.friendId || '').trim();
    if (!id || !isValidSyncId(id)) {
      this.state = 'error';
      this.errorMessage = 'This invitation link does not contain a valid friend ID.';
      return;
    }
    if (!this.favoriteService.syncEnabled) {
      this.state = 'disabled';
      return;
    }
    try {
      const profile = await this.favoriteService.lookupProfile(id);
      if (!profile) {
        this.state = 'not-found';
        return;
      }
      this.profile = profile;
      this.state = 'confirm';
    } catch (error) {
      this.state = 'error';
      this.errorMessage =
        error instanceof Error ? error.message : 'Could not load friend profile.';
    }
  }

  get displayName(): string {
    return this.profile?.nickname?.trim() || this.friendId;
  }

  async addFriend() {
    if (!this.profile) {
      return;
    }
    this.favoriteService.addFriend(
      this.friendId.trim(),
      this.profile.nickname || undefined
    );
    const toast = await this.toastCtrl.create({
      message: 'Friend added',
      duration: 1800,
      position: 'bottom',
    });
    await toast.present();
    await this.modalCtrl.dismiss({ added: true });
  }

  openSettings() {
    this.modalCtrl.dismiss({ settings: true });
  }

  close() {
    this.modalCtrl.dismiss();
  }
}
