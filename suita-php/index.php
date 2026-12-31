<?php
declare(strict_types=1);

require_once __DIR__ . '/src/bootstrap.php';
require_once __DIR__ . '/src/Templates.php';

$ctx = amvil_games_boot();
amvil_ensure_session_cookie($ctx);

$nonce = SecurityHeaders::generateNonce();
SecurityHeaders::applyPortalHeaders($nonce, $ctx['isHttps']);

$catalog = $ctx['vault']->listCatalog();
$vaultCount = count(array_filter(
    $catalog,
    static fn(array $g): bool => ($g['protectedSource'] ?? '') === 'encrypted-vault'
));

echo Templates::renderPortalHtml($nonce, count($catalog), $vaultCount);
