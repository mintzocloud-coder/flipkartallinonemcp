# Flipkart Seller API — Official Coverage Research

Research date: 2026-09-27. Every endpoint implemented in this MCP is traceable
to Flipkart's **official** Marketplace Seller API v3.0 documentation. Nothing is
scraped, and no endpoint/field was invented.

## Official sources

| # | Document | URL |
|---|----------|-----|
| 1 | API index (all endpoints) | https://seller.flipkart.com/api-docs/fmsapi_index.html |
| 2 | Auth, app setup, token flows | https://seller.flipkart.com/api-docs/FMSAPI.html |
| 3 | Listing Management API reference | https://seller.flipkart.com/api-docs/listing-api-docs/LMAPIRef.html |
| 4 | Inventory Management tutorial (attributeValues shapes) | https://seller.flipkart.com/api-docs/listing-api-docs/InventoryTut.html |
| 5 | Order Management API reference | https://seller.flipkart.com/api-docs/order-api-docs/OMAPIRef.html |
| 6 | GET /v2/orders/?orderItemIds= | https://seller.flipkart.com/api-docs/order-api-docs/GetbyOrderItemIdsListRef.html |
| 7 | GET /v2/orders/{orderItemId} | https://seller.flipkart.com/api-docs/order-api-docs/GetbyOrderRef.html |
| 8 | POST /v2/services/attempt detail | https://seller.flipkart.com/api-docs/order-api-docs/ServiceAttempt.html |
| 9 | Report Management API reference | https://seller.flipkart.com/api-docs/reports-api-docs/RMAPIRef.html |
| 10 | Token endpoint (official API Platform Hub) | https://flipkart.github.io/fk-api-platform-docs/docs/intro |
| 11 | Docs source (Token URL) | https://seller.flipkart.com/api-docs/_sources/FMSAPI.rst.txt |

## Base URLs

- Seller APIs: `https://api.flipkart.net/sellers`
- Reports APIs: `https://api.flipkart.net/reports` (no `/sellers` prefix — per doc #9)
- OAuth: `https://api.flipkart.net/oauth-service`

## Auth (docs #2, #10, #11)

- Self-access sellers: OAuth2 **client_credentials** grant.
- Token request: `GET /oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api`
  with `Authorization: Basic base64(appId:appSecret)`.
- Response: `{ access_token, token_type: "bearer", expires_in, scope: "Seller_Api" }`.
- Access token validity: **60 days**; refresh token: **180 days** (doc #2).
- API calls: `Authorization: Bearer <access_token>` + `Content-Type: application/json`.
- Expired token → HTTP 401; regenerate and retry (the client does this once automatically).
- Third-party/aggregator apps use the **authorization_code** flow instead — out of
  scope for this self-access server.

## Implemented endpoint → tool map

### Listings (doc #3)

| Endpoint | Tool |
|----------|------|
| POST /sellers/listings/v3 | flipkart_create_listing |
| POST /sellers/listings/v3/update | flipkart_update_listing |
| GET /sellers/listings/v3/{sku-ids} | flipkart_get_listings |
| POST /sellers/listings/v3/details (max 10 SKUs) | flipkart_get_listing_details |
| POST /sellers/listings/v3/product/search (batchNo pagination, ≤20/batch) | flipkart_search_products |
| POST /sellers/listings/v3/update/price | flipkart_update_prices |
| POST /sellers/listings/v3/update/inventory | flipkart_update_inventory |
| POST /sellers/listings/v3/search (batch of 500) | flipkart_search_listings |

Price/inventory bodies use Flipkart's documented `attributeValues` shape
(`{skuId, listingId, attributeValues: {mrp, selling_price, stock_count,
procurement_type, ...}}`) from doc #4.

### Orders & shipments (doc #5, #6, #7)

| Endpoint | Tool |
|----------|------|
| POST /sellers/v3/shipments/filter/ | flipkart_search_shipments |
| GET /sellers/v3/shipments?shipmentIds=\|orderItemIds=\|orderIds= (exactly one) | flipkart_get_shipments_by_ids |
| GET /sellers/v3/shipments/{shipmentIds} (recommended ≤25) | flipkart_get_shipment |
| GET /sellers/v2/orders/?orderItemIds= (max 100) | flipkart_get_order_items |
| GET /sellers/v2/orders/{orderItemId} | flipkart_get_order_item |
| POST /sellers/v3/shipments/labels | flipkart_generate_labels |
| GET /sellers/v3/shipments/{shipmentIds}/labels | flipkart_download_labels |
| POST /sellers/v3/shipments/{shipmentIds}/labelOnly/pdf | flipkart_download_label_only_pdf |
| GET /sellers/v3/shipments/{shipmentIds}/invoices | flipkart_download_invoices |
| POST /sellers/v3/shipments/dispatch | flipkart_dispatch_shipments |
| POST /sellers/v3/shipments/cancel | flipkart_cancel_shipments |
| GET /sellers/v3/shipments/handover/counts?locationId= | flipkart_get_handover_counts |
| POST /sellers/v3/shipments/manifest | flipkart_create_manifest |
| POST /sellers/v3/shipments/selfShip/dispatch | flipkart_selfship_dispatch |
| POST /sellers/v3/shipments/selfShip/delivery | flipkart_selfship_delivery |

### Returns (doc #5)

| Endpoint | Tool |
|----------|------|
| GET /sellers/v2/returns (≤25/page, nextUrl) | flipkart_list_returns |
| GET /sellers/v2/returns?returnIds= | flipkart_get_returns_by_ids |
| POST /sellers/v2/returns/approve | flipkart_approve_return |
| POST /sellers/v2/returns/reject | flipkart_reject_return |
| POST /sellers/v2/returns/complete | flipkart_complete_return |
| POST /sellers/v2/returns/pickup | flipkart_mark_return_pickup |

### Reports (doc #9)

| Endpoint | Tool |
|----------|------|
| POST /reports/:reportTypeIdentifier | flipkart_trigger_report |
| GET /reports/:reportId/detail | flipkart_get_report_status |

Valid `reportTypeIdentifier` values come from Flipkart's official Report Types
table (FBF Reports, Settlement Reports); the identifier is passed verbatim.

### Service fulfilment (doc #5, #8)

| Endpoint | Tool |
|----------|------|
| POST /sellers/v2/services/attempt (≤100/request) | flipkart_service_attempt |
| POST /sellers/v2/services/complete | flipkart_service_complete |

## Honest gaps (official API surface NOT implemented)

1. **GET /v3/shipments/otc/{locationId}** — docs say "This API will be available soon."
   Not implemented (not available).
2. **OTC returns-task dashboard APIs** (`/v3/returns/tasks/*`, `/v3/returns/otc/*`) —
   field-executive handover flows tied to the Seller Hub dashboard; niche, skipped.
3. **Order Management Notification Service** (webhooks) — subscription exists in the
   docs, but receiving webhooks needs a seller-hosted public callback URL, which an
   MCP stdio server cannot provide. Documented as a gap, not faked.
4. **HyperLocal listing APIs** (`/listings/v3/hyperlocal*`) — niche marketplace
   segment, skipped.
5. **Seller FTP** — bulk feed over FTP, not a REST workflow; out of scope for MCP tools.
6. **Ads / Financials beyond reports** — no publicly documented seller Ads or
   settlement-query REST endpoints were found in the official v3.0 docs (community
   projects claim some, but they are not traceable to official docs, so they are
   NOT implemented here).
7. **Rate limits** — Flipkart does not publish numeric rate limits in the public
   API docs. The client treats HTTP 429 as throttling with a retry-hint; sellers
   should stay conservative during sale events.
8. **Request-body schemas** — where the official reference documents method+path+
   purpose but not the full body schema, tools forward a documented payload
   verbatim (see tool descriptions) instead of inventing fields.
