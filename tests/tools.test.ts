import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer, TOOL_NAMES, assertToolInventoryMatches } from '../src/server.js';
import { FlipkartClient } from '../src/flipkart/client.js';

const BASE = 'https://api.flipkart.net';

interface RecordedCall {
  url: string;
  method: string;
  body: string | undefined;
}

/** Scripted HTTP backend: token endpoint + programmable API responses. */
function makeBackend() {
  const calls: RecordedCall[] = [];
  // queue of [matcher, response] for API calls
  const routes: Array<{ match: (url: string, method: string) => boolean; respond: () => Response }> = [];
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

  const fetchFn = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
    const method = (init?.method ?? 'GET').toUpperCase();
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
    if (url.includes('/oauth-service/oauth/token')) {
      return json({ access_token: 'test-token', token_type: 'bearer', expires_in: 3600, scope: 'Seller_Api' });
    }
    const route = routes.find(r => r.match(url, method));
    if (route) return route.respond();
    return json({ ok: true });
  });

  return {
    calls,
    routes,
    json,
    fetchFn: fetchFn as unknown as typeof fetch,
    lastBody(): unknown {
      const last = calls[calls.length - 1];
      return last?.body ? JSON.parse(last.body) : undefined;
    }
  };
}

async function makeMcpClient(backend: ReturnType<typeof makeBackend>) {
  const flipkart = new FlipkartClient({
    appId: 'id',
    appSecret: 'secret',
    baseUrl: BASE,
    fetchFn: backend.fetchFn,
    tokenRefreshBufferMs: 0
  });
  const server = createServer(() => flipkart);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), mcp.connect(clientTransport)]);
  return mcp;
}

describe('tool inventory', () => {
  it('registers exactly the canonical 33 tools, each documented', async () => {
    const backend = makeBackend();
    const mcp = await makeMcpClient(backend);
    const { tools } = await mcp.listTools();
    const names = tools.map(t => t.name);
    expect(names).toHaveLength(33);
    expect(names).toHaveLength(new Set(names).size); // no duplicates
    assertToolInventoryMatches(names);
    expect(new Set(names)).toEqual(new Set(TOOL_NAMES));
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.inputSchema, tool.name).toBeTruthy();
    }
  });

  it('starts without Flipkart credentials configured (lazy auth)', () => {
    expect(() => createServer()).not.toThrow();
  });
});

describe('listings tools → documented endpoints', () => {
  let backend: ReturnType<typeof makeBackend>;
  let mcp: Awaited<ReturnType<typeof makeMcpClient>>;
  beforeEach(async () => {
    backend = makeBackend();
    mcp = await makeMcpClient(backend);
  });

  it('flipkart_get_listings → GET /sellers/listings/v3/{sku-ids}', async () => {
    await mcp.callTool({ name: 'flipkart_get_listings', arguments: { skuIds: ['SKU1', 'SKU2'] } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.method).toBe('GET');
    expect(api?.url).toBe(`${BASE}/sellers/listings/v3/SKU1,SKU2`);
  });

  it('flipkart_update_prices → POST /sellers/listings/v3/update/price with attributeValues', async () => {
    await mcp.callTool({
      name: 'flipkart_update_prices',
      arguments: { updates: [{ skuId: 'SKU1', listingId: 'L1', mrp: '100', sellingPrice: '80' }] }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.method).toBe('POST');
    expect(api?.url).toBe(`${BASE}/sellers/listings/v3/update/price`);
    expect(backend.lastBody()).toEqual([
      { skuId: 'SKU1', listingId: 'L1', attributeValues: { mrp: '100', selling_price: '80' } }
    ]);
  });

  it('flipkart_update_inventory → POST /sellers/listings/v3/update/inventory', async () => {
    await mcp.callTool({
      name: 'flipkart_update_inventory',
      arguments: { updates: [{ skuId: 'SKU1', stockCount: '10', procurementType: 'REGULAR' }] }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/listings/v3/update/inventory`);
    expect(backend.lastBody()).toEqual([
      { skuId: 'SKU1', attributeValues: { stock_count: '10', procurement_type: 'REGULAR' } }
    ]);
  });

  it('flipkart_search_products → POST /sellers/listings/v3/product/search with batchNo', async () => {
    await mcp.callTool({
      name: 'flipkart_search_products',
      arguments: { batchNo: 2, internalState: 'ACTIVE' }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/listings/v3/product/search`);
    expect(backend.lastBody()).toEqual({ batchNo: 2, internalState: 'ACTIVE' });
  });

  it('flipkart_get_listing_details enforces max 10 SKUs', async () => {
    const result = await mcp.callTool({
      name: 'flipkart_get_listing_details',
      arguments: { skuIds: Array.from({ length: 11 }, (_, i) => `S${i}`) }
    });
    expect(result.isError).toBe(true);
  });
});

describe('orders tools → documented endpoints', () => {
  let backend: ReturnType<typeof makeBackend>;
  let mcp: Awaited<ReturnType<typeof makeMcpClient>>;
  beforeEach(async () => {
    backend = makeBackend();
    mcp = await makeMcpClient(backend);
  });

  it('flipkart_search_shipments → POST /sellers/v3/shipments/filter/', async () => {
    await mcp.callTool({
      name: 'flipkart_search_shipments',
      arguments: { filter: { shipmentState: ['APPROVED'] }, pageSize: 50 }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.method).toBe('POST');
    expect(api?.url).toBe(`${BASE}/sellers/v3/shipments/filter/`);
    expect(backend.lastBody()).toEqual({ filter: { shipmentState: ['APPROVED'] }, pageSize: 50 });
  });

  it('flipkart_get_shipments_by_ids accepts exactly one id type', async () => {
    await mcp.callTool({ name: 'flipkart_get_shipments_by_ids', arguments: { orderIds: ['OD1', 'OD2'] } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/v3/shipments?orderIds=OD1%2COD2`);
    const bad = await mcp.callTool({
      name: 'flipkart_get_shipments_by_ids',
      arguments: { orderIds: ['OD1'], shipmentIds: ['S1'] }
    });
    expect(bad.isError).toBe(true);
    const text = (bad.content as Array<{ text: string }>)[0]!.text;
    expect(text).toMatch(/exactly one/i);
  });

  it('flipkart_get_order_items → GET /sellers/v2/orders/?orderItemIds=', async () => {
    await mcp.callTool({ name: 'flipkart_get_order_items', arguments: { orderItemIds: ['OI1', 'OI2'] } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/v2/orders/?orderItemIds=OI1%2COI2`);
  });

  it('flipkart_get_order_item → GET /sellers/v2/orders/{orderItemId}', async () => {
    await mcp.callTool({ name: 'flipkart_get_order_item', arguments: { orderItemId: 'OI1' } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/v2/orders/OI1`);
  });

  it('flipkart_dispatch_shipments → POST /sellers/v3/shipments/dispatch', async () => {
    await mcp.callTool({ name: 'flipkart_dispatch_shipments', arguments: { shipmentIds: ['S1'] } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.method).toBe('POST');
    expect(api?.url).toBe(`${BASE}/sellers/v3/shipments/dispatch`);
    expect(backend.lastBody()).toEqual({ shipmentIds: ['S1'] });
  });

  it('flipkart_get_handover_counts → GET with locationId query', async () => {
    await mcp.callTool({ name: 'flipkart_get_handover_counts', arguments: { locationId: 'LOC1' } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/v3/shipments/handover/counts?locationId=LOC1`);
  });
});

describe('returns / reports / services tools → documented endpoints', () => {
  let backend: ReturnType<typeof makeBackend>;
  let mcp: Awaited<ReturnType<typeof makeMcpClient>>;
  beforeEach(async () => {
    backend = makeBackend();
    mcp = await makeMcpClient(backend);
  });

  it('flipkart_list_returns → GET /sellers/v2/returns', async () => {
    await mcp.callTool({ name: 'flipkart_list_returns', arguments: {} });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.method).toBe('GET');
    expect(api?.url).toBe(`${BASE}/sellers/v2/returns`);
  });

  it('flipkart_approve_return → POST /sellers/v2/returns/approve', async () => {
    await mcp.callTool({
      name: 'flipkart_approve_return',
      arguments: { returnIds: ['R1'], techVisit: false }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/v2/returns/approve`);
    expect(backend.lastBody()).toEqual({ returnIds: ['R1'], techVisit: false });
  });

  it('flipkart_trigger_report → POST /reports/:type (no /sellers prefix)', async () => {
    await mcp.callTool({
      name: 'flipkart_trigger_report',
      arguments: {
        reportTypeIdentifier: 'settlement_report',
        parameters: { from_date: '2026-08-01', to_date: '2026-08-31' }
      }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.method).toBe('POST');
    expect(api?.url).toBe(`${BASE}/reports/settlement_report`);
    expect(backend.lastBody()).toEqual({
      parameters: { from_date: '2026-08-01', to_date: '2026-08-31' }
    });
  });

  it('flipkart_get_report_status → GET /reports/:id/detail', async () => {
    backend.routes.push({
      match: url => url.includes('/reports/R-1/detail'),
      respond: () =>
        backend.json({ report_id: 'R-1', status: 'COMPLETED', location: `${BASE}/storage/x`, metadata: {} })
    });
    const result = await mcp.callTool({ name: 'flipkart_get_report_status', arguments: { reportId: 'R-1' } });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/reports/R-1/detail`);
    const text = (result.content as Array<{ text: string }>)[0]!.text;
    expect(JSON.parse(text).status).toBe('COMPLETED');
  });

  it('flipkart_service_attempt → POST /sellers/v2/services/attempt with documented fields', async () => {
    await mcp.callTool({
      name: 'flipkart_service_attempt',
      arguments: {
        services: [
          {
            deliveryDate: '2026-09-20',
            newDeliveryDate: '2026-09-22',
            reason: 'CUSTOMER_NOT_AVAILABLE',
            subReason: 'DOOR_LOCKED',
            serviceFulfilmentId: 'SF1'
          }
        ]
      }
    });
    const api = backend.calls.find(c => !c.url.includes('oauth-service'));
    expect(api?.url).toBe(`${BASE}/sellers/v2/services/attempt`);
    expect(backend.lastBody()).toEqual({
      services: [
        {
          deliveryDate: '2026-09-20',
          newDeliveryDate: '2026-09-22',
          reason: 'CUSTOMER_NOT_AVAILABLE',
          subReason: 'DOOR_LOCKED',
          serviceFulfilmentId: 'SF1'
        }
      ]
    });
  });
});

describe('error classification', () => {
  it('surfaces throttling hint on HTTP 429', async () => {
    const backend = makeBackend();
    backend.routes.push({
      match: () => true,
      respond: () => new Response('slow down', { status: 429 })
    });
    const mcp = await makeMcpClient(backend);
    const result = await mcp.callTool({ name: 'flipkart_list_returns', arguments: {} });
    expect(result.isError).toBe(true);
    const text = (result.content as Array<{ text: string }>)[0]!.text;
    const parsed = JSON.parse(text) as { errorClass: string; hint: string };
    expect(parsed.errorClass).toBe('throttling');
    expect(parsed.hint).toMatch(/exponential backoff/i);
  });

  it('surfaces auth hint on HTTP 403 without leaking the token', async () => {
    const backend = makeBackend();
    backend.routes.push({
      match: () => true,
      respond: () => new Response(JSON.stringify({ message: 'forbidden' }), { status: 403 })
    });
    const mcp = await makeMcpClient(backend);
    const result = await mcp.callTool({ name: 'flipkart_list_returns', arguments: {} });
    const text = (result.content as Array<{ text: string }>)[0]!.text;
    const parsed = JSON.parse(text) as { errorClass: string };
    expect(parsed.errorClass).toBe('auth');
    expect(text).not.toContain('test-token');
  });
});
