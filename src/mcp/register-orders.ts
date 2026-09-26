/**
 * Order & Shipment Management tools — official Flipkart Marketplace Seller API v3.0.
 * Source: https://seller.flipkart.com/api-docs/order-api-docs/OMAPIRef.html
 * plus the v2 order-item endpoints:
 *   https://seller.flipkart.com/api-docs/order-api-docs/GetbyOrderItemIdsListRef.html
 *   https://seller.flipkart.com/api-docs/order-api-docs/GetbyOrderRef.html
 * Base: https://api.flipkart.net/sellers
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { FlipkartClient } from '../flipkart/client.js';
import { guardToolHandler } from './result.js';

type ClientFactory = () => FlipkartClient;

const shipmentIdsSchema = z.array(z.string().min(1)).min(1).max(100);

export function registerOrderTools(server: McpServer, client: ClientFactory): string[] {
  server.registerTool(
    'flipkart_search_shipments',
    {
      description:
        'Search shipments using filters (POST /sellers/v3/shipments/filter/). Filters by order ' +
        'date, dispatch date, shipment states, and seller SKU ID. The first call returns a finite ' +
        'number of results based on pageSize; follow the next-page URL in the response for more. ' +
        'The filter object is forwarded verbatim. Read-only.',
      inputSchema: z.object({
        filter: z.record(z.string(), z.unknown()).optional(),
        pageSize: z.number().int().min(1).max(200).optional()
      }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Search Flipkart shipments' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/filter/', {
          body: { filter: input.filter ?? {}, ...(input.pageSize ? { pageSize: input.pageSize } : {}) }
        })
      )
  );

  server.registerTool(
    'flipkart_get_shipments_by_ids',
    {
      description:
        'Get shipment details by ID (GET /sellers/v3/shipments). Accepts shipmentIds, orderIds, ' +
        'OR orderItemIds — exactly one type per call. Returns shipmentDetails with the specified ' +
        'items and all their sub-shipments and packages. Read-only.',
      inputSchema: z
        .object({
          shipmentIds: z.array(z.string().min(1)).min(1).max(100).optional(),
          orderIds: z.array(z.string().min(1)).min(1).max(100).optional(),
          orderItemIds: z.array(z.string().min(1)).min(1).max(100).optional()
        })
        .refine(
          d => [d.shipmentIds, d.orderIds, d.orderItemIds].filter(Boolean).length === 1,
          'Provide exactly one of shipmentIds, orderIds, or orderItemIds.'
        ),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart shipments by ID' }
    },
    input =>
      guardToolHandler(async () => {
        const query: Record<string, string> = {};
        if (input.shipmentIds) query.shipmentIds = input.shipmentIds.join(',');
        if (input.orderIds) query.orderIds = input.orderIds.join(',');
        if (input.orderItemIds) query.orderItemIds = input.orderItemIds.join(',');
        return client().request('GET', '/sellers/v3/shipments', { query });
      })
  );

  server.registerTool(
    'flipkart_get_shipment',
    {
      description:
        'Get shipping and tracking details for shipment IDs (GET /sellers/v3/shipments/{shipmentIds}). ' +
        'Recommended limit is 25 shipmentIds per call. Returns delivery/billing address, tracking ID, ' +
        'buyer address, etc. Buyer contact number and email are provided only for self-ship ' +
        'shipments. Read-only.',
      inputSchema: z.object({ shipmentIds: z.array(z.string().min(1)).min(1).max(25) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart shipment tracking details' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', `/sellers/v3/shipments/${input.shipmentIds.map(encodeURIComponent).join(',')}`)
      )
  );

  server.registerTool(
    'flipkart_get_order_items',
    {
      description:
        'Get order details for a list of order item IDs (GET /sellers/v2/orders/?orderItemIds=...). ' +
        'Maximum 100 orderItemIds per request. The orderItemId is the primary identifier for ' +
        'seller actions on an order item. Read-only.',
      inputSchema: z.object({ orderItemIds: z.array(z.string().min(1)).min(1).max(100) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart order items' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', '/sellers/v2/orders/', { query: { orderItemIds: input.orderItemIds.join(',') } })
      )
  );

  server.registerTool(
    'flipkart_get_order_item',
    {
      description:
        'Get details for a single order item (GET /sellers/v2/orders/{orderItemId}). Includes ' +
        'status (APPROVED, PACKING_IN_PROGRESS, PACKED, READY_TO_DISPATCH, PICKUP_COMPLETE, ' +
        'CANCELLED, SHIPPED, DELIVERED, RETURN_REQUESTED, RETURNED), SLA dates, quantity, title, ' +
        'listingId, FSN, SKU, and freebies. Read-only.',
      inputSchema: z.object({ orderItemId: z.string().min(1) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart order item detail' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', `/sellers/v2/orders/${encodeURIComponent(input.orderItemId)}`)
      )
  );

  server.registerTool(
    'flipkart_generate_labels',
    {
      description:
        'Generate invoice and shipping labels for shipments and mark them as packed ' +
        '(POST /sellers/v3/shipments/labels, also known as the Pack API). Takes invoice details ' +
        'in the request; serialized products (serial/IMEI) must include that input. Write operation.',
      inputSchema: z.object({
        shipmentIds: shipmentIdsSchema,
        invoiceDetails: z.record(z.string(), z.unknown()).optional()
      }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Generate Flipkart shipping labels' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/labels', {
          body: { shipmentIds: input.shipmentIds, ...(input.invoiceDetails ? { invoiceDetails: input.invoiceDetails } : {}) }
        })
      )
  );

  server.registerTool(
    'flipkart_download_labels',
    {
      description:
        'Download integrated shipping label and invoice for packed shipments ' +
        '(GET /sellers/v3/shipments/{shipmentIds}/labels). Produces a single merged PDF when ' +
        'multiple shipment IDs are passed. Returns the PDF as base64 with its content type. Read-only.',
      inputSchema: z.object({ shipmentIds: shipmentIdsSchema }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Download Flipkart shipping labels (PDF)' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', `/sellers/v3/shipments/${input.shipmentIds.map(encodeURIComponent).join(',')}/labels`)
      )
  );

  server.registerTool(
    'flipkart_download_label_only_pdf',
    {
      description:
        'Download labels only (no invoice) for shipments in PDF format ' +
        '(POST /sellers/v3/shipments/{shipmentIds}/labelOnly/pdf). Returns the PDF as base64 ' +
        'with its content type. Read-only.',
      inputSchema: z.object({ shipmentIds: shipmentIdsSchema }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Download Flipkart labels-only PDF' }
    },
    input =>
      guardToolHandler(async () =>
        client().request(
          'POST',
          `/sellers/v3/shipments/${input.shipmentIds.map(encodeURIComponent).join(',')}/labelOnly/pdf`
        )
      )
  );

  server.registerTool(
    'flipkart_download_invoices',
    {
      description:
        'Get invoices for packed shipments (GET /sellers/v3/shipments/{shipmentIds}/invoices). ' +
        'Returns a PDF document as base64. Read-only.',
      inputSchema: z.object({ shipmentIds: shipmentIdsSchema }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Download Flipkart invoices (PDF)' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', `/sellers/v3/shipments/${input.shipmentIds.map(encodeURIComponent).join(',')}/invoices`)
      )
  );

  server.registerTool(
    'flipkart_dispatch_shipments',
    {
      description:
        'Mark order items inside the shipments as "Ready to Dispatch" and notify logistics ' +
        'partners that the shipment is ready for pickup (POST /sellers/v3/shipments/dispatch). ' +
        'Write operation.',
      inputSchema: z.object({ shipmentIds: shipmentIdsSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Dispatch Flipkart shipments' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/dispatch', { body: { shipmentIds: input.shipmentIds } })
      )
  );

  server.registerTool(
    'flipkart_cancel_shipments',
    {
      description:
        'Cancel order items inside shipments that were already approved by the Flipkart ' +
        'Marketplace (POST /sellers/v3/shipments/cancel). Write operation.',
      inputSchema: z.object({ shipmentIds: shipmentIdsSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Cancel Flipkart shipments' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/cancel', { body: { shipmentIds: input.shipmentIds } })
      )
  );

  server.registerTool(
    'flipkart_get_handover_counts',
    {
      description:
        'Get the number of shipments in Ready-To-Dispatch state for a fulfillment location ' +
        '(GET /sellers/v3/shipments/handover/counts?locationId=). Read-only.',
      inputSchema: z.object({ locationId: z.string().min(1) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart handover counts' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', '/sellers/v3/shipments/handover/counts', { query: { locationId: input.locationId } })
      )
  );

  server.registerTool(
    'flipkart_create_manifest',
    {
      description:
        'Get the manifest PDF for shipments belonging to the specified vendor/location ' +
        '(POST /sellers/v3/shipments/manifest). Returns the PDF as base64 with its content type. ' +
        'Read-only.',
      inputSchema: z.object({
        vendorId: z.string().min(1).optional(),
        locationId: z.string().min(1).optional()
      }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Create Flipkart shipment manifest' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/manifest', {
          body: {
            ...(input.vendorId ? { vendorId: input.vendorId } : {}),
            ...(input.locationId ? { locationId: input.locationId } : {})
          }
        })
      )
  );

  server.registerTool(
    'flipkart_selfship_dispatch',
    {
      description:
        'Self-ship: mark items as dispatched from the seller warehouse ' +
        '(POST /sellers/v3/shipments/selfShip/dispatch). Invoice details are required. Use the ' +
        'deliveryPartner name and deliveryPartnerCode from Flipkart\'s allowed vendor list. ' +
        'Write operation.',
      inputSchema: z.object({
        shipmentIds: shipmentIdsSchema,
        invoiceDetails: z.record(z.string(), z.unknown()).optional(),
        deliveryPartner: z.string().min(1).optional(),
        deliveryPartnerCode: z.string().min(1).optional()
      }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Self-ship dispatch on Flipkart' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/selfShip/dispatch', {
          body: {
            shipmentIds: input.shipmentIds,
            ...(input.invoiceDetails ? { invoiceDetails: input.invoiceDetails } : {}),
            ...(input.deliveryPartner ? { deliveryPartner: input.deliveryPartner } : {}),
            ...(input.deliveryPartnerCode ? { deliveryPartnerCode: input.deliveryPartnerCode } : {})
          }
        })
      )
  );

  server.registerTool(
    'flipkart_selfship_delivery',
    {
      description:
        'Self-ship: mark items as delivered to the buyer ' +
        '(POST /sellers/v3/shipments/selfShip/delivery). For shipments with automated logistics ' +
        'updates, delivery status updates automatically and seller input is not needed. Write operation.',
      inputSchema: z.object({ shipmentIds: shipmentIdsSchema }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Self-ship delivery on Flipkart' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', '/sellers/v3/shipments/selfShip/delivery', { body: { shipmentIds: input.shipmentIds } })
      )
  );
  return [
    'flipkart_search_shipments',
    'flipkart_get_shipments_by_ids',
    'flipkart_get_shipment',
    'flipkart_get_order_items',
    'flipkart_get_order_item',
    'flipkart_generate_labels',
    'flipkart_download_labels',
    'flipkart_download_label_only_pdf',
    'flipkart_download_invoices',
    'flipkart_dispatch_shipments',
    'flipkart_cancel_shipments',
    'flipkart_get_handover_counts',
    'flipkart_create_manifest',
    'flipkart_selfship_dispatch',
    'flipkart_selfship_delivery'
  ];
}
