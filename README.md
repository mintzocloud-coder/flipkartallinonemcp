# Flipkart Seller MCP

Model Context Protocol server for the **official Flipkart Marketplace Seller
API v3.0** — listings, orders/shipments, returns, reports, and service
fulfilment. **33 tools**, every one mapped to a documented Flipkart endpoint
(see [docs/API-COVERAGE.md](docs/API-COVERAGE.md) for the source of each).

> Status: built and unit-tested against mocked HTTP contracts. **Never tested
> against a real Flipkart seller account** — connect a Self Access Application
> and verify before any production use.

## Setup

1. Log in to the [Flipkart Seller Hub](https://seller.flipkart.com/).
2. Go to **Manage Profile > Developer Access** and create a **Self Access
   Application** (for your own account's orders/listings — do not share it).
3. Copy the **Application ID** and **Application Secret**.

```bash
npm install
npm run build

export FLIPKART_APP_ID="your_application_id"
export FLIPKART_APP_SECRET="your_application_secret"
# optional: export FLIPKART_BASE_URL="https://api.flipkart.net"

npm start
```

### MCP client config (Claude Desktop etc.)

```json
{
  "mcpServers": {
    "flipkart": {
      "command": "node",
      "args": ["/path/to/flipkart-mcp/dist/src/index.js"],
      "env": {
        "FLIPKART_APP_ID": "your_application_id",
        "FLIPKART_APP_SECRET": "your_application_secret"
      }
    }
  }
}
```

## Auth

OAuth2 client-credentials flow (official docs): the server exchanges your app
credentials for a Bearer token at
`https://api.flipkart.net/oauth-service/oauth/token`, caches it until near
expiry (60-day validity per Flipkart), and transparently refreshes + retries
once on HTTP 401. Tokens and secrets are redacted from all tool output and
error messages.

## Tools (33)

**Listings (8):** `flipkart_create_listing`, `flipkart_update_listing`,
`flipkart_get_listings`, `flipkart_get_listing_details`,
`flipkart_search_products`, `flipkart_update_prices`,
`flipkart_update_inventory`, `flipkart_search_listings`

**Orders & shipments (15):** `flipkart_search_shipments`,
`flipkart_get_shipments_by_ids`, `flipkart_get_shipment`,
`flipkart_get_order_items`, `flipkart_get_order_item`,
`flipkart_generate_labels`, `flipkart_download_labels`,
`flipkart_download_label_only_pdf`, `flipkart_download_invoices`,
`flipkart_dispatch_shipments`, `flipkart_cancel_shipments`,
`flipkart_get_handover_counts`, `flipkart_create_manifest`,
`flipkart_selfship_dispatch`, `flipkart_selfship_delivery`

**Returns (6):** `flipkart_list_returns`, `flipkart_get_returns_by_ids`,
`flipkart_approve_return`, `flipkart_reject_return`,
`flipkart_complete_return`, `flipkart_mark_return_pickup`

**Reports (2):** `flipkart_trigger_report`, `flipkart_get_report_status`

**Service fulfilment (2):** `flipkart_service_attempt`, `flipkart_service_complete`

Read-only tools are annotated `readOnlyHint: true`. Write tools (price/stock
updates, dispatch, cancel, returns actions, report triggers) perform real
seller-account changes — use with care.

## Development

```bash
npm run typecheck   # tsc --noEmit (strict)
npm test            # vitest: 30 tests (unit + MCP-protocol contract tests, mocked HTTP)
npm run build       # compile to dist/
npm run ci          # typecheck + test + build
```

## Agent Skills

This repo ships [Agent Skills](https://modelcontextprotocol.io/docs/develop/build-with-skills) (`skills/*/SKILL.md`) — workflow knowledge that teaches AI agents *when and how* to use these MCP tools:

| Skill | Purpose |
|---|---|
| `flipkart-seller-ops` | Seller operations on Flipkart: listings, prices, inventory, orders/shipments, returns, reports, fulfillment. Read → analyze → recommend → approve → execute. Documents the known API gaps (ads/financials, webhooks, OTC). |

Skills follow the open Agent Skills format (YAML frontmatter `name` + `description`, kebab-case names matching directory names). `tests/skills.test.ts` validates the format on every run.

## Honest gaps

- The OTC shipment API is marked "available soon" by Flipkart — not implemented.
- Webhook notification subscriptions need a seller-hosted callback URL — not
  implementable in a stdio MCP server.
- HyperLocal listings, Seller FTP, and the OTC returns-task dashboard flows are
  out of scope.
- No official public REST endpoints were found for seller Ads or settlement
  queries beyond the Reports API, so none are implemented (community-claimed
  endpoints are not traceable to official docs).
- Flipkart publishes no numeric rate limits; HTTP 429 is surfaced with a
  backoff hint.

## Security

- No credentials in code — env vars only.
- All tool results and errors pass through credential redaction.
- No web scraping of Flipkart; official REST APIs only.
