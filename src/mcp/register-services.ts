/**
 * Service fulfilment tools (installation / service-partner flows) — official
 * Flipkart Marketplace Seller API v3.0.
 * Source: https://seller.flipkart.com/api-docs/order-api-docs/OMAPIRef.html
 *   and https://seller.flipkart.com/api-docs/order-api-docs/ServiceAttempt.html
 * Base: https://api.flipkart.net/sellers
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { FlipkartClient } from '../flipkart/client.js';
import { guardToolHandler } from './result.js';

type ClientFactory = () => FlipkartClient;

const serviceAttemptSchema = z.object({
  deliveryDate: z.string().min(1).describe('Delivery date for the ordered item'),
  newDeliveryDate: z.string().min(1).describe('New delivery attempt date'),
  reason: z.string().min(1).describe('Reason for failure'),
  subReason: z.string().min(1).describe('Sub-reason for failure'),
  comments: z.string().optional().describe('Optional comments on the service attempt'),
  serviceFulfilmentId: z.string().min(1).describe('Service fulfilment ID for the order')
});

export function registerServiceTools(server: McpServer, client: ClientFactory): string[] {
  server.registerTool(
    'flipkart_service_attempt',
    {
      description:
        'Mark a service attempt as done by the service partner ' +
        '(POST /sellers/v2/services/attempt). The next scheduled service date is also marked. ' +
        'Maximum 100 services per request. Write operation.',
      inputSchema: z.object({ services: z.array(serviceAttemptSchema).min(1).max(100) }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Record Flipkart service attempt' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v2/services/attempt', { body: { services: input.services } })
      )
  );

  server.registerTool(
    'flipkart_service_complete',
    {
      description:
        'Mark a service as completed with its details (POST /sellers/v2/services/complete). ' +
        'Self-ship service flow. Write operation.',
      inputSchema: z.object({
        serviceFulfilmentId: z.string().min(1),
        details: z.record(z.string(), z.unknown()).optional()
      }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Complete Flipkart service' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v2/services/complete', {
          body: {
            serviceFulfilmentId: input.serviceFulfilmentId,
            ...(input.details ? { details: input.details } : {})
          }
        })
      )
  );
  return ['flipkart_service_attempt', 'flipkart_service_complete'];
}
