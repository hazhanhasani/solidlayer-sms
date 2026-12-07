# SolidLayer SIM Gateway — integration notes

The SIM provider is integrated in the repository's `main` branch. It is optional: existing Faraz and SMS.ir providers remain available. The Worker uses the cPanel gateway through two Cloudflare secrets:

- `SIM_GATEWAY_URL`: full HTTPS URL of the cPanel `api.php` endpoint, without a query string.
- `SIM_GATEWAY_KEY`: the 64-character API key created in the cPanel panel with role **Cloudflare Worker**.

In the SolidLayer Patterns page, select **سیم‌کارت شخصی — cPanel** after the gateway and Android device are configured. On the SMS test page, use **بررسی اتصال درگاه و گوشی** to confirm the cPanel gateway is enabled and at least one device has polled recently. Automated events, manual support messages, and paid-renewal SMS use the SIM gateway. Delivery states are polled and shown separately from provider acceptance.

**Deployment is not performed by this repository change.** Before enabling production sending, deploy the reviewed `main` Worker against the intended D1 database, set the two secrets, install the cPanel package, connect an Android device, and test with a consenting number you control. Do not copy production D1 bindings or secrets into a staging environment. Never commit API keys, bot tokens, database passwords, or other secrets.
