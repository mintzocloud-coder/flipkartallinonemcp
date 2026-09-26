/**
 * Report Management tools — official Flipkart Marketplace Seller API v3.0.
 * Source: https://seller.flipkart.com/api-docs/reports-api-docs/RMAPIRef.html
 * Base: https://api.flipkart.net (note: no /sellers prefix for reports)
 *
 * Valid reportTypeIdentifier values come from Flipkart's official "Report Types"
 * table (FBF Reports, Settlement Reports). The identifier is passed verbatim.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { FlipkartClient } from '../flipkart/client.js';
import { guardToolHandler } from './result.js';

type ClientFactory = () => FlipkartClient;

export function registerReportTools(server: McpServer, client: ClientFactory): string[] {
  server.registerTool(
    'flipkart_trigger_report',
    {
      description:
        'Trigger generation of a report (POST /reports/:reportTypeIdentifier). Use the report ' +
        'type identifier from Flipkart\'s official Report Types table (e.g. FBF or Settlement ' +
        'reports). Pass report-specific parameters in `parameters` (use {} when none are ' +
        'required); correlation_id is an optional unique UUID per request. Returns a report_id ' +
        'for tracking. Write operation (starts an async job).',
      inputSchema: z.object({
        reportTypeIdentifier: z.string().min(1),
        correlationId: z.string().uuid().optional(),
        parameters: z.record(z.string(), z.unknown())
      }),
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: true, title: 'Trigger Flipkart report' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('POST', `/reports/${encodeURIComponent(input.reportTypeIdentifier)}`, {
          body: {
            ...(input.correlationId ? { correlation_id: input.correlationId } : {}),
            parameters: input.parameters
          }
        })
      )
  );

  server.registerTool(
    'flipkart_get_report_status',
    {
      description:
        'Get the status of a triggered report (GET /reports/:reportId/detail). Status is one of ' +
        'TRIGGERED, PROCESSING, COMPLETED, EXPIRED, FAILED. When COMPLETED, the response includes ' +
        'a download location URI and metadata with the URL expiry — download the report before ' +
        'that timestamp. Read-only.',
      inputSchema: z.object({ reportId: z.string().min(1) }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true, title: 'Get Flipkart report status' }
    },
    input =>
      guardToolHandler(async () =>
        client().request('GET', `/reports/${encodeURIComponent(input.reportId)}/detail`)
      )
  );
  return ['flipkart_trigger_report', 'flipkart_get_report_status'];
}
