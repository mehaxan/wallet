import { Injectable, signal } from '@angular/core';
import { VERSION_INFO } from '../version.generated';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }

  /** No answer from the server: offline, DNS, or the server is down. */
  get offline(): boolean {
    return this.status === 0;
  }
}

export interface RequestOptions {
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/**
 * Thin fetch wrapper. Every request carries the CSRF header and the app
 * version; a 426 means this build is too old (FR-VER-5).
 */
@Injectable({ providedIn: 'root' })
export class Api {
  readonly upgradeRequired = signal(false);
  /** Bumped whenever the server says the session is gone. */
  readonly signedOut = signal(0);

  async request<T>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { 'x-wallet-client': 'web', 'x-app-version': VERSION_INFO.version };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
    let res: Response;
    try {
      res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin', signal: opts.signal });
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      throw new ApiError(0, 'offline', 'You are offline');
    }
    if (res.status === 426) this.upgradeRequired.set(true);
    if (!res.ok) {
      let code = 'error';
      let message = `Something went wrong (${res.status})`;
      let details: unknown;
      try {
        const j = (await res.json()) as { error?: { code: string; message: string; details?: unknown } };
        if (j.error) ({ code, message, details } = j.error);
      } catch {
        // not JSON (proxy error page)
      }
      if (res.status === 502 || res.status === 503 || res.status === 504) throw new ApiError(0, 'offline', 'The server is not reachable');
      if (res.status === 401 && code !== 'second_factor_required' && !path.startsWith('/auth/')) this.signedOut.update((n) => n + 1);
      throw new ApiError(res.status, code, message, details);
    }
    if (res.status === 204) return undefined as T;
    const type = res.headers.get('content-type') ?? '';
    return (type.includes('json') ? await res.json() : await res.text()) as T;
  }

  get<T>(path: string, opts?: RequestOptions) {
    return this.request<T>('GET', path, undefined, opts);
  }

  post<T>(path: string, body: unknown = {}, opts?: RequestOptions) {
    return this.request<T>('POST', path, body, opts);
  }

  patch<T>(path: string, body: unknown, opts?: RequestOptions) {
    return this.request<T>('PATCH', path, body, opts);
  }

  put<T>(path: string, body: unknown, opts?: RequestOptions) {
    return this.request<T>('PUT', path, body, opts);
  }

  delete<T>(path: string, opts?: RequestOptions) {
    return this.request<T>('DELETE', path, undefined, opts);
  }
}

/** Human message for any error thrown by the API client. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Something went wrong. Try again.';
}

export function uuid(): string {
  return crypto.randomUUID();
}
