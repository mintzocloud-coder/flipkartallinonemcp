/**
 * Listing Management tools — official Flipkart Marketplace Seller API v3.0.
 * Source: https://seller.flipkart.com/api-docs/listing-api-docs/LMAPIRef.html
 * Base: https://api.flipkart.net/sellers
 *
 * Request bodies for price/inventory updates use Flipkart's documented
 * `attributeValues` shape (see the official Inventory Management tutorial:
 * https://seller.flipkart.com/api-docs/listing-api-docs/InventoryTut.html),
 * with documented attribute names: mrp, selling_price, stock_count,
 * procurement_type, procurement_sla, listing_status, shipping charges, etc.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { FlipkartClient } from '../flipkart/client.js';
import { guardToolHandler } from './result.js';

type ClientFactory = () => FlipkartClient;

const payloadSchema = z
  .record(z.string(), z.unknown())
  .describe(
    'Forwarded verbatim as the request body. Use the field names from the ' +
      'official Flipkart Listing API reference for your account.'
  );

const priceUpdateSchema = z.object({
  skuId: z.string().min(1),
  listingId: z.string().min(1).optional(),
  mrp: z.string().min(1).optional(),
  sellingPrice: z.string().min(1).optional()
});

const inventoryUpdateSchema = z.object({
  skuId: z.string().min(1),
  listingId: z.string().min(1).optional(),
  stockCount: z.string().min(1).optional(),
  procurementType: z.string().min(1).optional()
});

export function registerListingTools(server: McpServer, client: ClientFactory): string[] {
  server.registerTool(
    'flipkart_create_listing',
    {
      description:
        'Create product listings in the Flipkart Marketplace (POST /sellers/listings/v3). ' +
        'Creates new listings against the specified SKUs; if a SKU already exists, its listing ' +
        'information is overwritten. Provide the listing payload per the official Flipkart ' +
        'Listing API reference — it is forwarded unchanged. Write operation.',
      inputSchema: z.object({ payload: payloadSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Create Flipkart listings' }
    },
    input => guardToolHandler(async () => client().request('POST', '/sellers/listings/v3', { body: input.payload }))
  );

  server.registerTool(
    'flipkart_update_listing',
    {
      description:
        'Update product listings in the Flipkart Marketplace (POST /sellers/listings/v3/update). ' +
        'Updates listings against the specified SKUs; unknown SKUs return an error. ' +
        'Provide the listing payload per the official Flipkart Listing API reference — it is ' +
        'forwarded unchanged. Write operation.',
      inputSchema: z.object({ payload: payloadSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Update Flipkart listings' }
    },
    input => guardToolHandler(async () => client().request('POST', '/sellers/listings/v3/update', { body: input.payload }))
  );

  server.registerTool(
    'flipkart_get_listings',
    {
      description:
        'Retrieve the information listed against the provided SKU IDs ' +
        '(GET /sellers/listings/v3/{sku-ids}). SKUs missing from the system are reported in ' +
        'the `unavailable` field of the response. Read-only.',
      inputSchema: z.object({ skuIds: z.array(z.string().min(1)).min(1).max(100) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart listings by SKU' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', `/sellers/listings/v3/${input.skuIds.map(encodeURIComponent).join(',')}`)
      )
  );

  server.registerTool(
    'flipkart_get_listing_details',
    {
      description:
        'Retrieve detailed listing information for the specified SKU IDs ' +
        '(POST /sellers/listings/v3/details). Maximum 10 SKU IDs per request. Missing SKUs ' +
        'appear in `unavailable`; invalid SKU IDs in `invalid`. Read-only.',
      inputSchema: z.object({ skuIds: z.array(z.string().min(1)).min(1).max(10) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get detailed Flipkart listing info' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/listings/v3/details', { body: { skuIds: input.skuIds } })
      )
  );

  server.registerTool(
    'flipkart_search_products',
    {
      description:
        'Retrieve listings and product details for the given search criteria ' +
        '(POST /sellers/listings/v3/product/search). Returns at most 20 listings per batch; ' +
        'use batchNo for pagination (start at 0 and increment). Optionally filter by ' +
        'internalState. Read-only.',
      inputSchema: z.object({
        batchNo: z.number().int().min(0),
        internalState: z.string().min(1).optional()
      }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Search Flipkart products/listings' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/listings/v3/product/search', {
          body: { batchNo: input.batchNo, ...(input.internalState ? { internalState: input.internalState } : {}) }
        })
      )
  );

  server.registerTool(
    'flipkart_update_prices',
    {
      description:
        "Update listing prices against the specified SKUs (POST /sellers/listings/v3/update/price). " +
        'Each entry is sent with Flipkart\'s documented attributeValues shape ' +
        '({skuId, listingId, attributeValues: {mrp, selling_price}}); see the official Inventory ' +
        'Management tutorial for valid attribute names. Unknown SKUs return an error. Write operation.',
      inputSchema: z.object({ updates: z.array(priceUpdateSchema).min(1).max(100) }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Update Flipkart listing prices' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/listings/v3/update/price', {
          body: input.updates.map(u => ({
            skuId: u.skuId,
            ...(u.listingId ? { listingId: u.listingId } : {}),
            attributeValues: {
              ...(u.mrp ? { mrp: u.mrp } : {}),
              ...(u.sellingPrice ? { selling_price: u.sellingPrice } : {})
            }
          }))
        })
      )
  );

  server.registerTool(
    'flipkart_update_inventory',
    {
      description:
        "Update listing inventory against the specified SKUs (POST /sellers/listings/v3/update/inventory). " +
        'Each entry is sent with Flipkart\'s documented attributeValues shape ' +
        '({skuId, listingId, attributeValues: {stock_count, procurement_type}}); see the official ' +
        'Inventory Management tutorial for valid attribute names. Unknown SKUs return an error. ' +
        'Write operation.',
      inputSchema: z.object({ updates: z.array(inventoryUpdateSchema).min(1).max(100) }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Update Flipkart listing inventory' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/listings/v3/update/inventory', {
          body: input.updates.map(u => ({
            skuId: u.skuId,
            ...(u.listingId ? { listingId: u.listingId } : {}),
            attributeValues: {
              ...(u.stockCount ? { stock_count: u.stockCount } : {}),
              ...(u.procurementType ? { procurement_type: u.procurementType } : {})
            }
          }))
        })
      )
  );

  server.registerTool(
    'flipkart_search_listings',
    {
      description:
        'Fetch all of the seller\'s listings along with FSN and SKU in a batch of 500 ' +
        '(POST /sellers/listings/v3/search). Optional filter object is forwarded verbatim. Read-only.',
      inputSchema: z.object({ filter: z.record(z.string(), z.unknown()).optional() }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Search all Flipkart listings' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/listings/v3/search', {
          body: input.filter ?? {}
        })
      )
  );
  return [
    'flipkart_create_listing',
    'flipkart_update_listing',
    'flipkart_get_listings',
    'flipkart_get_listing_details',
    'flipkart_search_products',
    'flipkart_update_prices',
    'flipkart_update_inventory',
    'flipkart_search_listings'
  ];
}
