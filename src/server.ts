import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { FlipkartClient } from './flipkart/client.js';
import { registerListingTools } from './mcp/register-listings.js';
import { registerOrderTools } from './mcp/register-orders.js';
import { registerReturnTools } from './mcp/register-returns.js';
import { registerReportTools } from './mcp/register-reports.js';
import { registerServiceTools } from './mcp/register-services.js';

export function createServer(clientFactory?: () => FlipkartClient): McpServer {
  const server = new McpServer({
    name: 'flipkart-seller-mcp',
    version: '0.1.0',
    description:
      'MCP server for the official Flipkart Marketplace Seller API v3.0 — listings, ' +
      'orders/shipments, returns, reports, and service fulfilment. Every tool maps to a ' +
      'documented Flipkart endpoint (see docs/API-COVERAGE.md).'
  });

  // Lazy: credentials are validated when the first tool runs, so the server can
  // start (and be unit-tested) without live Flipkart credentials configured.
  // Tests may inject their own factory.
  let client: FlipkartClient | null = null;
  const getClient = clientFactory ?? ((): FlipkartClient => {
    if (!client) {
      const config = loadConfig();
      client = new FlipkartClient({
        appId: config.appId,
        appSecret: config.appSecret,
        baseUrl: config.baseUrl
      });
    }
    return client;
  });

  registerListingTools(server, getClient);
  registerOrderTools(server, getClient);
  registerReturnTools(server, getClient);
  registerReportTools(server, getClient);
  registerServiceTools(server, getClient);

  return server;
}

/**
 * The canonical tool inventory. Used by tests to guard against accidental
 * tool additions/removals; every name must map to an officially documented
 * Flipkart endpoint (see docs/API-COVERAGE.md).
 */
export const TOOL_NAMES: readonly string[] = [
  // listings (8)
  'flipkart_create_listing',
  'flipkart_update_listing',
  'flipkart_get_listings',
  'flipkart_get_listing_details',
  'flipkart_search_products',
  'flipkart_update_prices',
  'flipkart_update_inventory',
  'flipkart_search_listings',
  // orders & shipments (15)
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
  'flipkart_selfship_delivery',
  // returns (6)
  'flipkart_list_returns',
  'flipkart_get_returns_by_ids',
  'flipkart_approve_return',
  'flipkart_reject_return',
  'flipkart_complete_return',
  'flipkart_mark_return_pickup',
  // reports (2)
  'flipkart_trigger_report',
  'flipkart_get_report_status',
  // service fulfilment (2)
  'flipkart_service_attempt',
  'flipkart_service_complete'
];

/** Asserts the live server registration matches the canonical inventory. */
export function assertToolInventoryMatches(registered: readonly string[]): void {
  const missing = TOOL_NAMES.filter(n => !registered.includes(n));
  const extra = registered.filter(n => !TOOL_NAMES.includes(n));
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      `Tool inventory mismatch. Missing: ${missing.join(', ') || 'none'}. ` +
        `Extra: ${extra.join(', ') || 'none'}.`
    );
  }
}

export async function startStdioServer(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
