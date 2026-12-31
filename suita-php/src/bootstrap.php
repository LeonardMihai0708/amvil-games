<?php
declare(strict_types=1);

require_once __DIR__ . '/VaultCrypto.php';
require_once __DIR__ . '/TicketStore.php';
require_once __DIR__ . '/GamesVault.php';
require_once __DIR__ . '/SecurityHeaders.php';

/**
 * Inițializează contextul aplicației AMVIL GAMES pentru Apache + PHP 8.4 (Suita AMVIL).
 * @return array{vault: GamesVault, tickets: TicketStore, cookieName: string, cookiePath: string, isHttps: bool}
 */
function amvil_games_boot(): array
{
    $codDir = dirname(__DIR__);
    $appRoot = dirname($codDir);
    $fisiereCandidate = $appRoot . DIRECTORY_SEPARATOR . 'fisiere';
    $storageRoot = is_dir($fisiereCandidate) ? $fisiereCandidate : ($codDir . DIRECTORY_SEPARATOR . 'data');

    $vaultDir = $storageRoot . DIRECTORY_SEPARATOR . 'vault';
    $configDir = $storageRoot . DIRECTORY_SEPARATOR . 'config';
    $dataDir = $storageRoot . DIRECTORY_SEPARATOR . 'data';

    foreach ([$vaultDir, $configDir, $dataDir] as $dir) {
        if (!is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
    }

    $secretsFile = $configDir . DIRECTORY_SEPARATOR . 'secrets.json';
    $secrets = null;
    if (is_file($secretsFile)) {
        $decoded = json_decode((string) file_get_contents($secretsFile), true);
        if (is_array($decoded) && !empty($decoded['ticket_secret']) && !empty($decoded['vault_key'])) {
            $secrets = $decoded;
        }
    }
    if ($secrets === null) {
        $secrets = [
            'ticket_secret' => bin2hex(random_bytes(32)),
            'vault_key' => bin2hex(random_bytes(32)),
            'created_at' => gmdate('c'),
        ];
        file_put_contents($secretsFile, json_encode($secrets, JSON_PRETTY_PRINT), LOCK_EX);
    }

    $envTicketSecret = trim((string) (getenv('GAMES_TICKET_SECRET') ?: ''));
    $envVaultKey = trim((string) (getenv('GAMES_VAULT_KEY') ?: ''));
    $disableDemo = getenv('DISABLE_DEMO_GAMES') === '1';

    $ticketSecret = $envTicketSecret !== '' ? $envTicketSecret : (string) $secrets['ticket_secret'];
    $vaultKey = $envVaultKey !== '' ? $envVaultKey : (string) $secrets['vault_key'];

    $tickets = new TicketStore($dataDir . DIRECTORY_SEPARATOR . 'tickets.sqlite', $ticketSecret, 20000);
    $vault = new GamesVault(
        $codDir . DIRECTORY_SEPARATOR . 'games-demo',
        $vaultDir,
        $vaultKey,
        !$disableDemo
    );

    $scriptDir = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php'))), '/');
    $cookiePath = $scriptDir === '' ? '/' : implode('/', array_map('rawurlencode', explode('/', ltrim($scriptDir, '/'))));
    if ($cookiePath !== '/') {
        $cookiePath = '/' . $cookiePath . '/';
    }

    return [
        'vault' => $vault,
        'tickets' => $tickets,
        'cookieName' => 'amvil_games_sid',
        'cookiePath' => $cookiePath,
        'isHttps' => SecurityHeaders::isHttps(),
    ];
}

function amvil_ensure_session_cookie(array $ctx): string
{
    /** @var TicketStore $tickets */
    $tickets = $ctx['tickets'];
    $cookieName = $ctx['cookieName'];
    $existing = $tickets->readVerifiedSession($_COOKIE[$cookieName] ?? null);
    if ($existing !== null) {
        return $existing;
    }
    $session = $tickets->createSignedSession();
    setcookie($cookieName, $session['cookieValue'], [
        'expires' => time() + 86400,
        'path' => $ctx['cookiePath'],
        'secure' => $ctx['isHttps'],
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    return $session['sid'];
}
