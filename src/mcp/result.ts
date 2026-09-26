import { FlipkartApiError, redactValue } from '../flipkart/client.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** Success envelope: human-readable text + structured content. */
export function toolResult(value: unknown): CallToolResult {
  const safeValue = redactValue(value);
  const structured =
    safeValue && typeof safeValue === 'object'
      ? (safeValue as Record<string, unknown>)
      : { value: safeValue };
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(safeValue, null, 2) }],
    structuredContent: structured
  };
}

export type ToolErrorClass = 'throttling' | 'auth' | 'validation' | 'transient' | 'unknown';

const HINTS: Record<ToolErrorClass, string> = {
  throttling:
    'Flipkart throttled the request (HTTP 429). Wait and retry with exponential backoff; do not retry in a tight loop.',
  auth: 'Flipkart authorization failed (HTTP 401/403). Check FLIPKART_APP_ID / FLIPKART_APP_SECRET and regenerate the Self Access Application credentials if needed.',
  validation:
    'Flipkart rejected the request as invalid (HTTP 4xx). Check the tool description for required parameter formats.',
  transient:
    'Transient Flipkart-side error (HTTP 5xx). Retry once after a short wait; escalate to the user if it persists.',
  unknown: 'Ask the user; do not retry blindly.'
};

function classify(error: unknown): ToolErrorClass {
  if (error instanceof FlipkartApiError) {
    if (error.status === 429) return 'throttling';
    if (error.status === 401 || error.status === 403) return 'auth';
    if (error.status >= 400 && error.status < 500) return 'validation';
    if (error.status >= 500) return 'transient';
  }
  return 'unknown';
}

/** Wraps a tool handler: returns toolResult on success, classified error otherwise. */
export async function guardToolHandler(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return toolResult(await fn());
  } catch (error) {
    const errorClass = classify(error);
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            { ok: false, errorClass, hint: HINTS[errorClass], message },
            null,
            2
          )
        }
      ],
      isError: true
    };
  }
}
