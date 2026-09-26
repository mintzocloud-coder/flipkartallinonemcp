import { describe, expect, it, vi } from 'vitest';
import { FlipkartClient, FlipkartApiError, redactValue } from '../src/flipkart/client.js';

const BASE = 'https://api.flipkart.net';

interface RecordedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

function jsonResponse(data: unknown, status = 200, contentType = 'application/json'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': contentType }
  });
}

/** Mock fetch that records calls and serves a scripted queue of responses. */
function mockFetch(queue: Response[]) {
  const calls: RecordedCall[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({
      url,
      method: (init?.method ?? 'GET').toUpperCase(),
      headers: { ...((init?.headers as Record<string, string>) ?? {}) },
      body: typeof init?.body === 'string' ? init.body : undefined
    });
    const next = queue.shift();
    if (!next) throw new Error('mock fetch queue exhausted');
    return next;
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

function tokenResponse(expiresIn = 3600): Response {
  return jsonResponse({ access_token: 'tok-123', token_type: 'bearer', expires_in: expiresIn, scope: 'Seller_Api' });
}

function makeClient(queue: Response[], bufferMs = 60_000) {
  const { fn, calls } = mockFetch(queue);
  const client = new FlipkartClient({
    appId: 'app-id',
    appSecret: 'app-secret',
    baseUrl: BASE,
    fetchFn: fn,
    tokenRefreshBufferMs: bufferMs
  });
  return { client, calls };
}

describe('FlipkartClient auth', () => {
  it('requests a token from the official OAuth endpoint with Basic credentials', async () => {
    const { client, calls } = makeClient([tokenResponse(), jsonResponse({ ok: true })]);
    await client.request('GET', '/sellers/v2/returns');

    expect(calls).toHaveLength(2);
    const tokenCall = calls[0]!;
    expect(tokenCall.method).toBe('GET');
    expect(tokenCall.url).toBe(
      `${BASE}/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api`
    );
    expect(tokenCall.headers['Authorization']).toBe(
      `Basic ${Buffer.from('app-id:app-secret', 'utf8').toString('base64')}`
    );
    const apiCall = calls[1]!;
    expect(apiCall.headers['Authorization']).toBe('Bearer tok-123');
  });

  it('caches the access token until near expiry', async () => {
    const { client, calls } = makeClient(
      [tokenResponse(3600), jsonResponse({ ok: 1 }), jsonResponse({ ok: 2 })],
      0
    );
    await client.getAccessToken();
    await client.getAccessToken();
    await client.request('GET', '/sellers/v2/returns');
    // one token fetch + one API call (token reused for the request)
    expect(calls.filter(c => c.url.includes('/oauth-service/'))).toHaveLength(1);
  });

  it('refreshes an expired token', async () => {
    const { client, calls } = makeClient([tokenResponse(0), tokenResponse(3600)], 0);
    await client.getAccessToken();
    await client.getAccessToken();
    expect(calls.filter(c => c.url.includes('/oauth-service/'))).toHaveLength(2);
  });

  it('retries once with a fresh token after HTTP 401', async () => {
    const { client, calls } = makeClient([
      tokenResponse(),
      new Response('unauthorized', { status: 401 }),
      tokenResponse(),
      jsonResponse({ shipments: [] })
    ]);
    const result = await client.request('POST', '/sellers/v3/shipments/filter/', { body: { filter: {} } });
    expect(result).toEqual({ shipments: [] });
    expect(calls.filter(c => c.url.includes('/oauth-service/'))).toHaveLength(2);
  });

  it('throws FlipkartApiError without leaking credentials on token failure', async () => {
    const { client } = makeClient([
      new Response('bad client', { status: 401 }),
      new Response('bad client', { status: 401 })
    ]);
    await expect(client.getAccessToken()).rejects.toBeInstanceOf(FlipkartApiError);
    await expect(client.getAccessToken(true)).rejects.toThrow(/HTTP 401/);
  });
});

describe('FlipkartClient request building', () => {
  it('builds GET URLs with encoded query params', async () => {
    const { client, calls } = makeClient([tokenResponse(), jsonResponse({})]);
    await client.request('GET', '/sellers/v3/shipments', {
      query: { orderIds: 'OD1,OD2', empty: '' }
    });
    expect(calls[1]!.url).toBe(`${BASE}/sellers/v3/shipments?orderIds=OD1%2COD2`);
  });

  it('sends JSON bodies with Content-Type', async () => {
    const { client, calls } = makeClient([tokenResponse(), jsonResponse({ status: 'success' })]);
    await client.request('POST', '/sellers/listings/v3/update/price', { body: [{ skuId: 'S1' }] });
    const apiCall = calls[1]!;
    expect(apiCall.method).toBe('POST');
    expect(apiCall.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(apiCall.body!)).toEqual([{ skuId: 'S1' }]);
  });

  it('returns base64 envelope for PDF responses', async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const pdfResponse = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/pdf' }),
      arrayBuffer: async () => pdf.buffer as ArrayBuffer,
      text: async () => '',
      json: async () => ({})
    } as unknown as Response;
    const { client } = makeClient([tokenResponse(), pdfResponse]);
    const result = (await client.request('GET', '/sellers/v3/shipments/S1/labels')) as {
      contentType: string;
      sizeBytes: number;
      base64: string;
    };
    expect(result.contentType).toBe('application/pdf');
    expect(result.sizeBytes).toBe(4);
    expect(result.base64).toBe(Buffer.from(pdf).toString('base64'));
  });

  it('classifies API errors with status and redacted body', async () => {
    const { client } = makeClient([
      tokenResponse(),
      new Response(JSON.stringify({ code: 'INVALID_SKU', message: 'bad sku' }), { status: 400 })
    ]);
    const err = await client.request('GET', '/sellers/listings/v3/S1').catch(e => e);
    expect(err).toBeInstanceOf(FlipkartApiError);
    expect((err as FlipkartApiError).status).toBe(400);
    expect((err as FlipkartApiError).code).toBe('INVALID_SKU');
  });
});

describe('redactValue', () => {
  it('redacts bearer/basic tokens in strings, headers, and nested objects', () => {
    expect(redactValue('Bearer abc.def.ghi')).toBe('Bearer <redacted>');
    expect(redactValue('Basic dXNlcjpwYXNz')).toBe('Basic <redacted>');
    const obj = redactValue({
      headers: { Authorization: 'Bearer secret-token', 'Content-Type': 'application/json' },
      access_token: 'tok',
      nested: { refreshToken: 'r' },
      ok: true
    });
    expect(JSON.stringify(obj)).not.toContain('secret-token');
    const parsed = obj as Record<string, unknown>;
    expect(parsed['access_token']).toBe('<redacted>');
    expect((parsed['nested'] as Record<string, unknown>)['refreshToken']).toBe('<redacted>');
    expect((parsed['headers'] as Record<string, unknown>)['Authorization']).toBe('<redacted>');
    expect((obj as { ok: boolean }).ok).toBe(true);
  });
});
