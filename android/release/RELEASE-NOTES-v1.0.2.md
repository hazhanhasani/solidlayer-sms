# SolidLayer SMS Gateway Android 1.0.2

- Keep the foreground SMS gateway service alive when the app screen is closed.
- Recover the service after Android reclaims the process, device reboot, or app update when auto-start is enabled.
- Keep the polling loop running with a partial wake lock while the gateway is active.
- Request exemption from battery optimization and document Xiaomi Autostart / No restrictions settings.
- Correct foreground-service type selection for Android 14 and Android 15+.
