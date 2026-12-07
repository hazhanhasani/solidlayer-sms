<?php
declare(strict_types=1);

/*
 * SolidLayer SMS Gateway maintenance runner.
 * CLI only: never expose this script as a web endpoint.
 *
 * This job does NOT send SMS. The Android foreground service is the
 * only component that can deliver queued jobs through the SIM card.
 * The runner expires stale queue entries and reports queue/device health.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/bootstrap.php';

$lockPath = __DIR__ . '/private/cron.lock';
$lock = @fopen($lockPath, 'c');
if ($lock === false) {
    fwrite(STDERR, "SolidLayer cron: cannot open private lock file\n");
    exit(1);
}
if (!flock($lock, LOCK_EX | LOCK_NB)) {
    fwrite(STDOUT, "SolidLayer cron: previous run is still active; skipped\n");
    fclose($lock);
    exit(0);
}

$logPath = __DIR__ . '/private/cron.log';
$writeLog = static function (array $entry) use ($logPath): void {
    try {
        $line = json_encode(
            $entry,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
        );
        if (is_file($logPath) && (int) @filesize($logPath) > 1048576) {
            @unlink($logPath . '.1');
            @rename($logPath, $logPath . '.1');
        }
        if (@file_put_contents($logPath, $line . PHP_EOL, FILE_APPEND | LOCK_EX) === false) {
            error_log('SolidLayer SMS cron: unable to write private cron log');
        }
        fwrite(STDOUT, $line . PHP_EOL);
    } catch (Throwable $e) {
        error_log('SolidLayer SMS cron logging failed: ' . get_class($e));
    }
};

$exitCode = 0;
$startedAt = microtime(true);

try {
    $d = db();
    $now = time();

    // Capture what is about to be transitioned, for an auditable run summary.
    $expiredQueued = (int) sql(
        $d,
        "SELECT COUNT(*) FROM sl_jobs WHERE status='queued' AND expires<=?",
        [$now]
    )->fetchColumn();

    $timedOutClaims = (int) sql(
        $d,
        "SELECT COUNT(*) FROM sl_jobs WHERE status='claimed' AND claimed_until<=?",
        [$now]
    )->fetchColumn();

    $stats = tx($d, static function (array $settings) use ($d, $now): array {
        // Reuse the same expiry rules as the HTTP API; do not invent a second queue policy.
        sweep($d, $now);

        $counts = [];
        foreach (sql($d, 'SELECT status,COUNT(*) AS n FROM sl_jobs GROUP BY status')->fetchAll() as $row) {
            $counts[(string) $row['status']] = (int) $row['n'];
        }

        $online = (int) sql(
            $d,
            "SELECT COUNT(*) FROM sl_keys WHERE role='device' AND enabled=1 AND last_seen>=?",
            [$now - 90]
        )->fetchColumn();

        $oldest = sql(
            $d,
            "SELECT MIN(created) FROM sl_jobs WHERE status='queued'"
        )->fetchColumn();

        return [
            'gateway_enabled' => (bool) $settings['enabled'],
            'online_devices' => $online,
            'counts' => $counts,
            'oldest_queued_seconds' => $oldest === false || $oldest === null
                ? 0
                : max(0, $now - (int) $oldest),
        ];
    });

    $autoUpdate = ['status' => 'not_run'];
    try {
        require_once __DIR__ . '/update.php';
        $autoUpdate = $GLOBALS['solidlayer_update_result'] ?? $autoUpdate;
    } catch (Throwable $updateError) {
        $autoUpdate = ['status' => 'error', 'error' => substr($updateError->getMessage(), 0, 180)];
    }

    $writeLog([
        'time_utc' => gmdate(DATE_ATOM, $now),
        'result' => 'ok',
        'auto_update_status' => $autoUpdate['status'] ?? 'unknown',
        'auto_update_version' => $autoUpdate['version'] ?? $autoUpdate['latest'] ?? null,
        'auto_update_error' => $autoUpdate['error'] ?? null,
        'gateway_enabled' => $stats['gateway_enabled'],
        'online_devices' => $stats['online_devices'],
        'queued_expired_this_run' => $expiredQueued,
        'claims_timed_out_this_run' => $timedOutClaims,
        'queued' => $stats['counts']['queued'] ?? 0,
        'claimed' => $stats['counts']['claimed'] ?? 0,
        'sent' => $stats['counts']['sent'] ?? 0,
        'delivered' => $stats['counts']['delivered'] ?? 0,
        'failed' => $stats['counts']['failed'] ?? 0,
        'uncertain' => $stats['counts']['uncertain'] ?? 0,
        'expired' => $stats['counts']['expired'] ?? 0,
        'cancelled' => $stats['counts']['cancelled'] ?? 0,
        'oldest_queued_seconds' => $stats['oldest_queued_seconds'],
        'uncertain_jobs_are_not_retried_automatically' => true,
        'duration_ms' => (int) round((microtime(true) - $startedAt) * 1000),
    ]);
} catch (Throwable $e) {
    $exitCode = 1;
    $writeLog([
        'time_utc' => gmdate(DATE_ATOM),
        'result' => 'error',
        'error_type' => get_class($e),
        'error' => substr($e->getMessage(), 0, 180),
        'duration_ms' => (int) round((microtime(true) - $startedAt) * 1000),
    ]);
} finally {
    flock($lock, LOCK_UN);
    fclose($lock);
}

exit($exitCode);
