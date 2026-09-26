/**
 * Minimal HTTP client for the official Flipkart Marketplace Seller APIs.
 *
 * Auth (official docs: seller.flipkart.com/api-docs — "Generating Access Tokens",
 * and flipkart.github.io/fk-api-platform-docs):
 *   GET {base}/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api
 *   with `Authorization: Basic base64(appId:appSecret)`.
 * Every seller API call then uses `Authorization: Bearer <access_token>`.
 *
 * Only endpoints documented in the official Flipkart Marketplace Seller API
 * v3.0 reference are called — see docs/API-COVERAGE.md for the source of each.
 */

export class FlipkartApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly body: unknown;
  constructor(status: number, message: string, code?: string, body?: unknown) {
    super(message);
    this.name = 'FlipkartApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export interface ClientOptions {
  appId: string;
  appSecret: string;
  baseUrl: string;
  fetchFn?: typeof fetch;
  /** Milliseconds of safety buffer before token expiry. Default 60_000. */
  tokenRefreshBufferMs?: number;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
}

function base64(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64');
}

/** Redact anything that looks like a credential before it reaches logs/errors. */
export function redactValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic <redacted>')
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/=]+/gi, 'Bearer <redacted>');
  }
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = /token|secret|password|authorization/i.test(k) ? '<redacted>' : redactValue(v);
    }
    return out;
  }
  return value;
}

export class FlipkartClient {
  private readonly appId: string;
  private readonly appSecret: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly bufferMs: number;
  private cachedToken: string | null = null;
  private tokenExpiresAt = 0;

  constructor(options: ClientOptions) {
    this.appId = options.appId;
    this.appSecret = options.appSecret;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.fetchFn = options.fetchFn ?? fetch;
    this.bufferMs = options.tokenRefreshBufferMs ?? 60_000;
  }

  /** OAuth2 client-credentials token, cached until near expiry. */
  async getAccessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cachedToken && Date.now() < this.tokenExpiresAt) {
      return this.cachedToken;
    }
    const url =
      `${this.baseUrl}/oauth-service/oauth/token` +
      `?grant_type=client_credentials&scope=${encodeURIComponent('Seller_Api')}`;
    const res = await this.fetchFn(url, {
      method: 'GET',
      headers: { Authorization: `Basic ${base64(`${this.appId}:${this.appSecret}`)}` }
    });
    if (!res.ok) {
      const text = await safeText(res);
      throw new FlipkartApiError(
        res.status,
        `Flipkart token request failed with HTTP ${res.status}`,
        undefined,
        redactValue(text)
      );
    }
    const data = (await res.json()) as TokenResponse;
    if (!data.access_token) {
      throw new FlipkartApiError(res.status, 'Flipkart token response had no access_token');
    }
    this.cachedToken = data.access_token;
    // expires_in is seconds; keep a safety buffer so we never use a stale token.
    this.tokenExpiresAt = Date.now() + Math.max(0, data.expires_in * 1000 - this.bufferMs);
    return this.cachedToken;
  }

  /**
   * Call a seller API. `path` is the documented path including its prefix,
   * e.g. `/sellers/v3/shipments/filter/` or `/reports/<type>`.
   */
  async request(
    method: 'GET' | 'POST',
    path: string,
    opts: { query?: Record<string, string>; body?: unknown } = {}
  ): Promise<unknown> {
    return this.requestWithAuth(method, path, opts, false);
  }

  private async requestWithAuth(
    method: 'GET' | 'POST',
    path: string,
    opts: { query?: Record<string, string>; body?: unknown },
    retried: boolean
  ): Promise<unknown> {
    const token = await this.getAccessToken();
    const url = this.buildUrl(path, opts.query);
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    const init: RequestInit = { method, headers };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    const res = await this.fetchFn(url, init);

    if (res.status === 401 && !retried) {
      // Token may have expired server-side; refresh once and retry.
      await this.getAccessToken(true);
      return this.requestWithAuth(method, path, opts, true);
    }
    if (!res.ok) {
      const text = await safeText(res);
      throw new FlipkartApiError(
        res.status,
        `Flipkart API ${method} ${path} failed with HTTP ${res.status}`,
        errorCodeOf(text),
        redactValue(truncate(text, 2000))
      );
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (/pdf|octet-stream/i.test(contentType)) {
      const buf = Buffer.from(await res.arrayBuffer());
      return { contentType, sizeBytes: buf.length, base64: buf.toString('base64') };
    }
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }

  private buildUrl(path: string, query?: Record<string, string>): string {
    const p = path.startsWith('/') ? path : `/${path}`;
    const qs = Object.entries(query ?? {})
      .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    return `${this.baseUrl}${p}${qs ? `?${qs}` : ''}`;
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '…' : text;
}

function errorCodeOf(text: string): string | undefined {
  try {
    const parsed = JSON.parse(text) as { code?: unknown; errorCode?: unknown };
    if (typeof parsed.code === 'string') return parsed.code;
    if (typeof parsed.errorCode === 'string') return parsed.errorCode;
  } catch {
    /* not JSON */
  }
  return undefined;
}
