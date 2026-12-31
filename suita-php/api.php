<?php
declare(strict_types=1);

require_once __DIR__ . '/src/bootstrap.php';

$ctx = amvil_games_boot();
/** @var GamesVault $vault */
$vault = $ctx['vault'];
/** @var TicketStore $tickets */
$tickets = $ctx['tickets'];

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cross-Origin-Resource-Policy: same-origin');
header('Cache-Control: no-store');

$action = (string) ($_GET['action'] ?? '');
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'GET' && $action === 'games') {
    if (!SecurityHeaders::checkFetchMetadata(['same-origin', 'none'])) {
        http_response_code(403);
        echo json_encode(['error' => 'Cerere cross-site blocată.']);
        exit;
    }
    amvil_ensure_session_cookie($ctx);
    echo json_encode(['games' => $vault->listCatalog()], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'POST' && $action === 'session') {
    if (!SecurityHeaders::checkFetchMetadata(['same-origin']) || !SecurityHeaders::isSameHostOrigin()) {
        http_response_code(403);
        echo json_encode(['error' => 'Origine neautorizată.']);
        exit;
    }

    $sid = $tickets->readVerifiedSession($_COOKIE[$ctx['cookieName']] ?? null);
    if ($sid === null) {
        http_response_code(401);
        echo json_encode(['error' => 'Sesiune lipsă sau expirată. Reîncarcă pagina portalului.']);
        exit;
    }

    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $limit = $tickets->checkRateLimit($sid . ':' . $ip, 60, 45);
    if (!$limit['allowed']) {
        header('Retry-After: ' . $limit['retryAfterSec']);
        http_response_code(429);
        echo json_encode(['error' => 'Prea multe lansări rapide. Încearcă din nou în câteva secunde.']);
        exit;
    }

    $gameId = (string) ($_GET['id'] ?? '');
    if (!$vault->hasGame($gameId)) {
        http_response_code(404);
        echo json_encode(['error' => 'Jocul nu a fost găsit.']);
        exit;
    }

    $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $issued = $tickets->mintPlaybackTicket($gameId, $sid, $ua);

    echo json_encode([
        'playUrl' => 'play.php?t=' . rawurlencode($issued['ticket']),
        'expiresAt' => $issued['expiresAt'],
        'ttlMs' => 20000,
    ]);
    exit;
}

http_response_code(404);
echo json_encode(['error' => 'Endpoint invalid.']);
