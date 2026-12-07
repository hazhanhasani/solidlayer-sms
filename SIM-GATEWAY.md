# SolidLayer SIM Gateway — integration notes

The SIM provider is integrated in the repository's `main` branch and is the default provider on the deployed instance. Faraz and SMS.ir remain available as manual alternatives. The Worker uses the cPanel gateway through two Cloudflare secrets:

- `SIM_GATEWAY_URL`: full HTTPS URL of the cPanel `api.php` endpoint, without a query string.
- `SIM_GATEWAY_KEY`: the 64-character API key created in the cPanel panel with role **Cloudflare Worker**.

The deployed Worker stores `provider=sim` in D1 by default. Its scheduled heartbeat checks the cPanel Worker key and phone connectivity every minute; the dashboard only marks the SIM provider ready after a recent successful check with an online phone. On the SMS test page, **بررسی اتصال درگاه و گوشی** performs the same live check. Test sends are blocked until the Worker is authorized, the gateway is enabled, and at least one phone is online. Automated events, manual support messages, and paid-renewal SMS use the SIM gateway. Delivery states are polled and shown separately from provider acceptance.

The live Worker has been deployed against the production D1 binding. The two Cloudflare secrets must remain set, the cPanel gateway must be enabled, and at least one Android device must be online before sending. Test only with a consenting number you control. Do not copy production D1 bindings or secrets into a staging environment. Never commit API keys, bot tokens, database passwords, or other secrets.
