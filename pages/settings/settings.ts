import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonItemDivider,
  IonItemGroup,
  IonLabel,
  IonList,
  ModalController,
  ToastController,
} from '@ionic/angular';
import { Subscription } from 'rxjs';

import { EventService } from '../../data/event.service';
import { FavoriteService, isValidSyncId } from '../../data/favorite.service';
import { FriendsPage } from '../friends/friends';
import { PrivacyPage } from '../privacy/privacy';

@Component({
  selector: 'page-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CommonModule,
    FormsModule,
    IonContent,
    IonList,
    IonItemGroup,
    IonItem,
    IonItemDivider,
    IonLabel,
    IonInput,
    IonButton,
    IonIcon,
  ],
  templateUrl: 'settings.html',
  styleUrls: ['settings.css', '../../styles/sticky.css'],
})
export class SettingsPage implements OnInit, OnDestroy {
  fahrplan: any = { src: '', version: '' };
  friend_id = '';
  existingSyncId = '';
  editUUID = false;
  syncIdDraft = '';
  busyAction: '' | 'enable' | 'delete' | 'switch' | 'friend' = '';

  private scheduleSubscription?: Subscription;

  constructor(
    public modalCtrl: ModalController,
    public favoriteService: FavoriteService,
    public eventService: EventService,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController
  ) {
    this.scheduleSubscription = this.eventService.onSchedule
      .asObservable()
      .subscribe((data) => {
        if (data && this.eventService.version) {
          this.fahrplan = { ...this.eventService.version };
        }
      });
  }

  ngOnInit() {}

  ngOnDestroy() {
    this.scheduleSubscription?.unsubscribe();
  }

  get inviteLink(): string {
    if (!this.favoriteService.uuid) {
      return '';
    }
    return (
      window.location.origin +
      '/add-friend?id=' +
      encodeURIComponent(this.favoriteService.uuid)
    );
  }

  get syncStatusText(): string {
    switch (this.favoriteService.syncStatus) {
      case 'loading':
        return 'syncing…';
      case 'synced':
        return 'synced';
      case 'error':
        return 'sync error';
      default:
        return 'local';
    }
  }

  async onSaveProfile() {
    this.favoriteService.save();
    await this.showToast('Saved');
  }

  onActivateSync() {
    const existingId = this.existingSyncId.trim();
    if (existingId && !isValidSyncId(existingId)) {
      void this.showAlert(
        'Invalid sync ID',
        'The sync ID must be 8-64 characters using letters, numbers, - or _.'
      );
      return;
    }
    this.alertCtrl
      .create({
        header: existingId ? 'Use existing sync ID?' : 'Activate public sync?',
        message: existingId
          ? `This connects this device to the existing public Firebase profile "${existingId}". Your local favorites, nickname and friends are merged into it and stored publicly. Anyone who knows the ID can read and modify it. You can delete it at any time with DELETE ME.`
          : 'Your nickname, favorites, friend IDs and friend nicknames will be stored in a public Firebase Firestore database under a random sync ID. Anyone who knows the ID can read and modify it. You can delete it at any time with DELETE ME. No data is sent to Firebase before you activate sync.',
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: existingId ? 'Connect' : 'Activate',
            role: 'confirm',
            handler: () => {
              void this.activateSync(existingId);
            },
          },
        ],
      })
      .then((alert) => alert.present());
  }

  private async activateSync(existingId = '') {
    if (this.busyAction) {
      return;
    }
    this.busyAction = 'enable';
    try {
      await this.favoriteService.enableSync(existingId || undefined);
      this.existingSyncId = '';
      if (this.favoriteService.syncStatus === 'error') {
        await this.showAlert(
          'Sync activated with an error',
          this.favoriteService.syncError ||
            'The initial upload failed. Your local data is still available and a later save will retry.'
        );
      } else {
        await this.showToast('Sync activated');
      }
    } catch (error) {
      await this.showAlert(
        'Could not activate sync',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      this.busyAction = '';
      this.editUUID = false;
    }
  }

  onDeleteAccount() {
    this.alertCtrl
      .create({
        header: 'DELETE ME?',
        message:
          'This permanently deletes your public profile from Firebase Firestore and switches this device back to a local-only account. Your favorites on this device stay. This cannot be undone.',
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'Delete',
            role: 'destructive',
            handler: () => {
              void this.deleteAccount();
            },
          },
        ],
      })
      .then((alert) => alert.present());
  }

  private async deleteAccount() {
    if (this.busyAction) {
      return;
    }
    this.busyAction = 'delete';
    try {
      await this.favoriteService.deleteRemoteAccount();
      this.editUUID = false;
      this.syncIdDraft = '';
      await this.showToast('Remote data deleted. Local-only mode active.');
    } catch (error) {
      await this.showAlert(
        'Could not delete remote data',
        (error instanceof Error ? error.message : String(error)) +
          ' Your profile is still active. Please try again.'
      );
    } finally {
      this.busyAction = '';
    }
  }

  onStartEditSyncId() {
    if (!this.favoriteService.syncEnabled) {
      return;
    }
    this.editUUID = !this.editUUID;
    this.syncIdDraft = this.editUUID ? this.favoriteService.uuid : '';
  }

  async saveSyncId() {
    if (this.busyAction) {
      return;
    }
    this.busyAction = 'switch';
    try {
      await this.favoriteService.switchAccount(this.syncIdDraft);
      this.editUUID = false;
      this.syncIdDraft = '';
      await this.showToast('Sync ID updated');
    } catch (error) {
      await this.showAlert(
        'Could not switch sync ID',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      this.busyAction = '';
    }
  }

  async copyFriendId() {
    if (!this.favoriteService.uuid) {
      return;
    }
    await this.copyText(this.favoriteService.uuid);
    await this.showToast('Friend ID copied');
  }

  async copyInviteLink() {
    if (!this.inviteLink) {
      return;
    }
    await this.copyText(this.inviteLink);
    await this.showToast('Invite link copied');
  }

  private async copyText(text: string) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch {
      // fall through to legacy fallback
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }

  async onAddFriend() {
    if (this.busyAction) {
      return;
    }
    const id = (this.friend_id || '').trim();
    if (!this.favoriteService.syncEnabled) {
      await this.showAlert(
        'Sync is turned off',
        'Friends use the public sync store. Activate sync in Settings first.'
      );
      return;
    }
    if (!isValidSyncId(id)) {
      await this.showAlert(
        'Invalid friend ID',
        'The friend ID must be 8-64 characters using letters, numbers, - or _.'
      );
      return;
    }
    if (id === this.favoriteService.uuid) {
      await this.showAlert('That is your own ID', 'You cannot add yourself as a friend.');
      return;
    }
    this.busyAction = 'friend';
    try {
      const profile = await this.favoriteService.lookupProfile(id);
      if (!profile) {
        await this.showAlert(
          'Profile not found',
          'No public profile exists for this friend ID.'
        );
        return;
      }
      this.favoriteService.addFriend(id, profile.nickname || undefined);
      this.friend_id = '';
      await this.showToast('Friend added');
    } catch (error) {
      await this.showAlert(
        'Could not add friend',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      this.busyAction = '';
    }
  }

  onDeleteFriend(id) {
    this.favoriteService.removeFriend(id);
  }

  openFriendsSchedule(f) {
    if (!this.favoriteService.syncEnabled) {
      void this.showAlert(
        'Sync is turned off',
        'Friends and their schedules are loaded from the public sync store. Activate sync in Settings first.'
      );
      return;
    }
    this.modalCtrl
      .create({
        component: FriendsPage,
        componentProps: { friendUuid: f },
        cssClass: 'app-modal',
      })
      .then((modal) => modal.present());
  }

  openPrivacy() {
    this.modalCtrl
      .create({
        component: PrivacyPage,
        cssClass: 'app-modal',
      })
      .then((modal) => modal.present());
  }

  private async showToast(message: string) {
    const toast = await this.toastCtrl.create({
      message,
      duration: 1800,
      position: 'bottom',
    });
    await toast.present();
  }

  private async showAlert(header: string, message: string) {
    const alert = await this.alertCtrl.create({
      header,
      message,
      buttons: ['OK'],
    });
    await alert.present();
  }
}
