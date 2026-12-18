import { Injectable } from '@angular/core';

export const PANTRY_ID = 'c1f21fea-716a-4a6b-9264-2df69a51c666';

export enum PantryPriority {
  LOW = 1,
  NORMAL = 2,
  HIGH = 3,
}

class RetryablePantryError extends Error {
  constructor(
    message: string,
    public readonly retryAfterMs: number | null = null
  ) {
    super(message);
  }
}

interface QueuedTask {
  priority: PantryPriority;
  sequence: number;
  attempts: number;
  run: () => Promise<any>;
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const date = Date.parse(value);
  if (!Number.isNaN(date)) {
    return Math.max(0, date - Date.now());
  }
  return null;
}

@Injectable({
  providedIn: 'root',
})
export class PantryClient {
  private readonly pantryStorageUrl =
    'https://getpantry.cloud/apiv1/pantry/' + PANTRY_ID + '/basket/';
  private readonly minRequestIntervalMs = 750;
  private readonly baseRetryDelayMs = 1000;
  private readonly maxRetryDelayMs = 30000;
  private readonly queue: QueuedTask[] = [];
  private nextSequence = 0;
  private nextAllowedAt = 0;
  private blockedUntil = 0;
  private processing = false;

  getBasket(
    uuid: string,
    priority: PantryPriority = PantryPriority.NORMAL
  ): Promise<any> {
    return this.enqueue(priority, () =>
      this.performRequest('GET', this.basketUrl(uuid))
    );
  }

  saveBasket(
    uuid: string,
    data: any,
    priority: PantryPriority = PantryPriority.HIGH
  ): Promise<any> {
    return this.enqueue(priority, () =>
      this.performRequest('POST', this.basketUrl(uuid), data)
    );
  }

  private basketUrl(uuid: string): string {
    return this.pantryStorageUrl + encodeURIComponent(uuid);
  }

  private enqueue<T>(
    priority: PantryPriority,
    run: () => Promise<T>
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        priority,
        sequence: this.nextSequence++,
        attempts: 0,
        run,
        resolve,
        reject,
      });
      void this.drain();
    });
  }

  private async performRequest(
    method: string,
    url: string,
    body?: any
  ): Promise<any> {
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers:
          body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new RetryablePantryError(`Pantry request failed: ${message}`);
    }

    if (response.ok) {
      const text = await response.text();
      if (!text) {
        return null;
      }
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    }

    if (response.status === 429) {
      throw new RetryablePantryError(
        'Pantry rate limit exceeded',
        parseRetryAfter(response.headers.get('Retry-After'))
      );
    }

    if (response.status === 408 || response.status >= 500) {
      throw new RetryablePantryError(
        `Pantry request failed with status ${response.status}`
      );
    }

    throw new Error(`Pantry request failed with status ${response.status}`);
  }

  private async drain(): Promise<void> {
    if (this.processing) {
      return;
    }
    this.processing = true;
    try {
      while (this.queue.length > 0) {
        this.sortQueue();
        const waitMs =
          Math.max(this.nextAllowedAt, this.blockedUntil) - Date.now();
        if (waitMs > 0) {
          await this.sleep(waitMs);
        }
        this.sortQueue();
        const task = this.queue.shift();
        if (!task) {
          continue;
        }
        this.nextAllowedAt = Date.now() + this.minRequestIntervalMs;
        try {
          task.resolve(await task.run());
        } catch (error) {
          if (error instanceof RetryablePantryError) {
            task.attempts++;
            const delayMs =
              error.retryAfterMs ?? this.computeBackoff(task.attempts);
            this.blockedUntil = Math.max(
              this.blockedUntil,
              Date.now() + delayMs
            );
            this.queue.push(task);
          } else {
            task.reject(error);
          }
        }
      }
    } finally {
      this.processing = false;
      if (this.queue.length > 0) {
        void this.drain();
      }
    }
  }

  private sortQueue(): void {
    this.queue.sort(
      (a, b) => b.priority - a.priority || a.sequence - b.sequence
    );
  }

  private computeBackoff(attempt: number): number {
    const exponential = this.baseRetryDelayMs * 2 ** (attempt - 1);
    const jitter = Math.floor(Math.random() * 250);
    return Math.min(this.maxRetryDelayMs, exponential) + jitter;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
