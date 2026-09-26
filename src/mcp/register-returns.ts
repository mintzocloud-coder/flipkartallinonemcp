/**
 * Returns Management tools — official Flipkart Marketplace Seller API v3.0.
 * Source: https://seller.flipkart.com/api-docs/order-api-docs/OMAPIRef.html
 * Base: https://api.flipkart.net/sellers
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { FlipkartClient } from '../flipkart/client.js';
import { guardToolHandler } from './result.js';

type ClientFactory = () => FlipkartClient;

const returnIdsSchema = z.array(z.string().min(1)).min(1).max(100);

export function registerReturnTools(server: McpServer, client: ClientFactory): string[] {
  server.registerTool(
    'flipkart_list_returns',
    {
      description:
        'List order items returned by the buyer or undelivered by the courier, with the reason ' +
        'for return (GET /sellers/v2/returns). The first call returns at most 25 results; follow ' +
        'the nextUrl field in the response for subsequent pages. Read-only.',
      inputSchema: z.object({ query: z.record(z.string(), z.string()).optional() }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'List Flipkart returns' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', '/sellers/v2/returns', input.query ? { query: input.query } : {})
      )
  );

  server.registerTool(
    'flipkart_get_returns_by_ids',
    {
      description:
        'Get details for specific returns (GET /sellers/v2/returns?returnIds=...). Read-only.',
      inputSchema: z.object({ returnIds: returnIdsSchema }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart returns by ID' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', '/sellers/v2/returns', { query: { returnIds: input.returnIds.join(',') } })
      )
  );

  server.registerTool(
    'flipkart_approve_return',
    {
      description:
        'Approve buyer-requested returns, with or without a tech visit ' +
        '(POST /sellers/v2/returns/approve). Self-ship flow. Write operation.',
      inputSchema: z.object({
        returnIds: returnIdsSchema,
        techVisit: z.boolean().optional()
      }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Approve Flipkart returns' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v2/returns/approve', {
          body: { returnIds: input.returnIds, ...(input.techVisit !== undefined ? { techVisit: input.techVisit } : {}) }
        })
      )
  );

  server.registerTool(
    'flipkart_reject_return',
    {
      description:
        'Mark buyer-requested returns as rejected (POST /sellers/v2/returns/reject). A tech ' +
        'visit service is mandatory to reject a return. Self-ship flow. Write operation.',
      inputSchema: z.object({ returnIds: returnIdsSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Reject Flipkart returns' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v2/returns/reject', { body: { returnIds: input.returnIds } })
      )
  );

  server.registerTool(
    'flipkart_complete_return',
    {
      description:
        'Acknowledge completion of returns to the seller warehouse ' +
        '(POST /sellers/v2/returns/complete). Self-ship flow. Write operation.',
      inputSchema: z.object({ returnIds: returnIdsSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Complete Flipkart returns' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v2/returns/complete', { body: { returnIds: input.returnIds } })
      )
  );

  server.registerTool(
    'flipkart_mark_return_pickup',
    {
      description:
        'Mark a return item as picked up from the buyer (POST /sellers/v2/returns/pickup). ' +
        'Self-ship flow. Write operation.',
      inputSchema: z.object({ returnIds: returnIdsSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Mark Flipkart return picked up' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v2/returns/pickup', { body: { returnIds: input.returnIds } })
      )
  );
  return [
    'flipkart_list_returns',
    'flipkart_get_returns_by_ids',
    'flipkart_approve_return',
    'flipkart_reject_return',
    'flipkart_complete_return',
    'flipkart_mark_return_pickup'
  ];
}
