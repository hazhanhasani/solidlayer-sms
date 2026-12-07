# Changelog

## 1.0.4
- Add a CLI-only cPanel cron runner with non-overlapping execution.
- Sweep expired queued jobs and mark timed-out claims as uncertain without unsafe automatic resend.
- Record queue counts and online-device health in a protected, rotating private log.
- Extend the signed-checksum updater to install the new cron runner with backup and rollback support.

## 1.0.2
- Panel source and updater are published in GitHub main.
- Manifest is checked on opening the update page.
- SHA-256 verification and private backups before file replacement.
- cPanel installer creates MySQL schema and admin account.

## 1.0.1
- Initial cPanel panel and SIM gateway API.
