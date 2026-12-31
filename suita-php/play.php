<?php
declare(strict_types=1);

require_once __DIR__ . '/src/bootstrap.php';
require_once __DIR__ . '/src/Templates.php';

$ctx = amvil_games_boot();
/** @var GamesVault $vault */
$vault = $ctx['vault'];
/** @var TicketStore $tickets */
$tickets = $ctx['tickets'];

if (!SecurityHeaders::checkFetchMetadata(['same-origin'], 'iframe')) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    echo 'Acces direct blocat: jocurile pot fi redate exclusiv în playerul portalului.';
    exit;
}

$ticket = (string) ($_GET['t'] ?? '');
$ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
$verification = $tickets->consumePlaybackTicket($ticket, $ua);

if (!$verification['ok']) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    echo 'Sesiune de joc expirată, deja utilizată sau neautorizată.';
    exit;
}

$bundle = $vault->loadPlayableGame((string) $verification['gameId']);
$nonce = SecurityHeaders::generateNonce();
SecurityHeaders::applyGameFrameHeaders($nonce, $ctx['isHttps']);

echo Templates::renderPlayerFrameHtml($bundle, $nonce);
