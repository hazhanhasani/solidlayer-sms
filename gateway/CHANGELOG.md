# Changelog

## 1.0.9
- Add a persistent cPanel contact book stored in MySQL.
- Add contact create, edit, delete, duplicate-mobile validation, groups, notes, search, and consent status.
- Add UTF-8 CSV import/export (up to 500 contacts per import), with validation and safe spreadsheet export.
- Allow selecting a consented, non-blocked contact to prefill the single-recipient SMS form.
- Automatically create the contacts table on existing installations without deleting or resetting existing data.

## 1.0.8
- Add cron-driven automatic GitHub update checks and installation (default enabled; configurable interval).
- Verify manifest structure, SHA-256 for every file, and PHP syntax before replacement.
- Keep timestamped backups, atomic writes, rollback on failure, and private update status history.
- Expand SIM templates to all 8 subscription events, 5 support/incident events, and paid-renewal payment links.
- Remove the legacy customer-panel hostname from all outgoing SMS drafts and sanitize previously stored templates.
- Route manual SIM support messages through the same editable, enabled/disabled SIM templates.

## 1.0.7
- Install the cPanel CLI-only cron runner through the six-file updater manifest.
- Detect the actual PHP CLI binary and panel path, and generate the matching one-minute Cron Jobs command.
- Report the latest private cron heartbeat and queue/device health in the dashboard.
- Expire stale queued jobs and mark timed-out claims as uncertain; do not automatically resend uncertain SMS jobs.
- Keep SMS delivery on the Android SIM gateway; Cron performs maintenance and monitoring only.

## 1.0.6
- Add a compatibility bridge for older five-file cPanel updaters.
- Accept both the legacy five-file manifest and the current six-file manifest.
- Apply only files declared in the manifest, while retaining checksum verification and rollback.
- Prevent the dashboard from showing a Cron command before cron.php is installed.
- After 1.0.6 is installed, a subsequent 1.0.7 update adds cron.php.

## 1.0.5
- Detect the actual cPanel PHP CLI binary and absolute cron.php path from the installed panel.
- Show a ready-to-copy one-minute Cron Jobs command and the latest protected cron heartbeat.
- Clarify that creating a cPanel cron entry requires cPanel API credentials; the dashboard does not request or store them.
- Use Android's remoteMessaging foreground-service type on Android 14+ for boot-start compatibility.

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
