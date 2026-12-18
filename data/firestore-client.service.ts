import { Injectable } from '@angular/core';

import { firebaseConfig } from '../app/environments/firebase.config';

export interface ProfileData {
  nickname: string;
  favorites: string[];
  friends: string[];
  friendsNicks: Record<string, string>;
  version: number;
}

export class FirestoreRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string | null = null
  ) {
    super(message);
  }
}

/**
 * Minimal, lazy Firestore REST client for public profiles.
 *
 * Profiles live at /profiles/{syncId}. The document ID is a random,
 * user-visible share ID and is also the only access credential (public store,
 * no authentication, matching the previous Pantry model).
 *
 * No request is made until getProfile / saveProfile / deleteProfile is called,
 * which only happens after sync has been explicitly activated in Settings.
 */
@Injectable({
  providedIn: 'root',
})
export class FirestoreClient {
  private readonly requestTimeoutMs = 15000;

  isConfigured(): boolean {
    return !!(firebaseConfig.projectId && firebaseConfig.apiKey);
  }

  async getProfile(profileId: string): Promise<ProfileData | null> {
    const response = await this.request('GET', this.documentUrl(profileId));
    if (response.status === 404) {
      const error = await this.readError(response);
      // A missing document and a missing/unprovisioned Firestore database both
      // return 404. Do not silently treat a missing database as "no profile".
      const lowerMessage = error.message.toLowerCase();
      // A missing document answers `Document "projects/..." not found.` — its
      // path contains "databases", so only treat non-document messages as
      // "database not provisioned".
      const missingDocument = lowerMessage.startsWith('document "');
      if (
        !missingDocument &&
        (lowerMessage.includes('database') || lowerMessage.includes('does not exist'))
      ) {
        throw new FirestoreRequestError(
          'Firestore is not set up for this Firebase project yet. Create a Cloud Firestore database and deploy firestore.rules.',
          404,
          error.status
        );
      }
      return null;
    }
    if (!response.ok) {
      throw await this.toRequestError(response);
    }
    const document = await response.json();
    return this.decodeProfile(document);
  }

  async saveProfile(profileId: string, profile: ProfileData): Promise<void> {
    const response = await this.request('PATCH', this.documentUrl(profileId), {
      fields: this.encodeProfile(profile),
    });
    if (!response.ok) {
      throw await this.toRequestError(response);
    }
  }

  async deleteProfile(profileId: string): Promise<void> {
    const response = await this.request('DELETE', this.documentUrl(profileId));
    if (response.ok || response.status === 404) {
      return;
    }
    throw await this.toRequestError(response);
  }

  private documentUrl(profileId: string): string {
    if (!this.isConfigured()) {
      throw new FirestoreRequestError(
        'Firebase is not configured. Add the Firebase web app config to app/environments/firebase.config.ts.',
        0
      );
    }
    const project = encodeURIComponent(firebaseConfig.projectId);
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    return (
      `https://firestore.googleapis.com/v1/projects/${project}` +
      `/databases/(default)/documents/profiles/${encodeURIComponent(profileId)}` +
      `?key=${apiKey}`
    );
  }

  private async request(
    method: string,
    url: string,
    body?: unknown
  ): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.requestTimeoutMs
    );
    try {
      return await fetch(url, {
        method,
        headers:
          body === undefined
            ? undefined
            : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new FirestoreRequestError(
        'Could not reach Firebase Firestore: ' + message,
        0
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readError(
    response: Response
  ): Promise<{ status: string | null; message: string; reason: string | null }> {
    try {
      const data = await response.json();
      const details = Array.isArray(data?.error?.details)
        ? data.error.details
        : [];
      const reason =
        details.find((detail: any) => typeof detail?.reason === 'string')
          ?.reason ?? null;
      return {
        status: data?.error?.status ?? null,
        message: data?.error?.message ?? response.statusText,
        reason,
      };
    } catch {
      return { status: null, message: response.statusText, reason: null };
    }
  }

  private async toRequestError(response: Response): Promise<FirestoreRequestError> {
    const error = await this.readError(response);
    const lowerMessage = error.message.toLowerCase();
    let message = error.message || `Firestore request failed (${response.status})`;
    if (
      error.reason === 'SERVICE_DISABLED' ||
      lowerMessage.includes('has not been used') ||
      (response.status === 403 && lowerMessage.includes('disabled'))
    ) {
      message =
        'Cloud Firestore is not enabled for this Firebase project yet. Create the database in the Firebase console and deploy firestore.rules.';
    } else if (response.status === 403 && error.status === 'PERMISSION_DENIED') {
      message =
        'Firebase Firestore denied the request. Make sure the Firestore database exists and the security rules from firestore.rules have been deployed.';
    }
    return new FirestoreRequestError(message, response.status, error.status);
  }

  private encodeProfile(profile: ProfileData): Record<string, unknown> {
    const friendNickFields: Record<string, unknown> = {};
    Object.entries(profile.friendsNicks || {}).forEach(([id, nickname]) => {
      friendNickFields[id] = { stringValue: nickname ?? '' };
    });

    return {
      nickname: { stringValue: profile.nickname ?? '' },
      favorites: {
        arrayValue: {
          values: (profile.favorites || []).map((guid) => ({
            stringValue: guid,
          })),
        },
      },
      friends: {
        arrayValue: {
          values: (profile.friends || []).map((id) => ({ stringValue: id })),
        },
      },
      friendsNicks: {
        mapValue: {
          fields: friendNickFields,
        },
      },
      version: { integerValue: String(profile.version ?? 1) },
    };
  }

  private decodeProfile(document: any): ProfileData {
    const fields = document?.fields || {};
    const favorites =
      fields.favorites?.arrayValue?.values
        ?.map((value: any) => value?.stringValue)
        .filter((value: unknown): value is string => typeof value === 'string') ||
      [];
    const friends =
      fields.friends?.arrayValue?.values
        ?.map((value: any) => value?.stringValue)
        .filter((value: unknown): value is string => typeof value === 'string') ||
      [];
    const friendsNicks: Record<string, string> = {};
    const nickFields = fields.friendsNicks?.mapValue?.fields || {};
    Object.entries(nickFields).forEach(([id, value]: [string, any]) => {
      if (typeof value?.stringValue === 'string') {
        friendsNicks[id] = value.stringValue;
      }
    });

    return {
      nickname: fields.nickname?.stringValue ?? '',
      favorites,
      friends,
      friendsNicks,
      version: Number(fields.version?.integerValue ?? 1),
    };
  }
}
