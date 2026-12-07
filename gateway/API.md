# SolidLayer SIM Gateway API

Endpoint: `https://host.example/api.php?action=ACTION`. HTTPS only. Send `X-API-Key` with a 64-character lowercase hex key. Worker and device keys are separate.

## Worker
- `POST ?action=send`: JSON `{"id":"<64 hex>","mobile":"09123456789","message":"متن پیام"}`. Response 202 means queued, not delivered.
- `GET ?action=status&id=<64 hex>`: job status for this Worker key.
- `GET ?action=health`: enabled state and online device count.

## Android device
- `POST ?action=pull`: body `{}`; returns one claimed job or `job:null`.
- `POST ?action=report`: JSON `{"id":"<64 hex>","status":"sent|delivered|failed|uncertain"}`.

Use a stable idempotency ID for retries. Never retry a message with unknown outcome under a new ID. Delivery confirmation depends on carrier support. See root `sim-gateway.mjs` for the Cloudflare Worker adapter.
