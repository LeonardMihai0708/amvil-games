<?php
declare(strict_types=1);

final class SecurityHeaders
{
    public static function generateNonce(): string
    {
        return base64_encode(random_bytes(16));
    }

    public static function isHttps(): bool
    {
        return !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
    }

    public static function applyPortalHeaders(string $nonce, bool $isHttps): void
    {
        $csp = implode('; ', [
            "default-src 'self'",
            "script-src 'nonce-{$nonce}' 'strict-dynamic' 'report-sample'",
            "style-src 'self'",
            "img-src 'self' data:",
            "frame-src 'self'",
            "object-src 'none'",
            "base-uri 'none'",
            "frame-ancestors 'none'",
            "form-action 'self'",
            "require-trusted-types-for 'script'",
        ]);

        header('Content-Type: text/html; charset=utf-8');
        header('Content-Security-Policy: ' . $csp);
        header('X-Frame-Options: DENY');
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Cross-Origin-Opener-Policy: same-origin-allow-popups');
        header('Cross-Origin-Resource-Policy: same-origin');
        header('Permissions-Policy: camera=(), geolocation=(), microphone=()');
        header('Cache-Control: no-store');
        if ($isHttps) {
            header('Strict-Transport-Security: max-age=300');
        }
    }

    public static function applyGameFrameHeaders(string $nonce, bool $isHttps): void
    {
        $csp = implode('; ', [
            "default-src 'none'",
            "script-src 'nonce-{$nonce}' 'strict-dynamic' 'report-sample'",
            "style-src 'nonce-{$nonce}'",
            'img-src data:',
            "connect-src 'none'",
            "font-src 'none'",
            "media-src 'none'",
            "frame-src 'none'",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'none'",
            "frame-ancestors 'self'",
            "require-trusted-types-for 'script'",
        ]);

        header('Content-Type: text/html; charset=utf-8');
        header('Content-Disposition: inline');
        header('Content-Security-Policy: ' . $csp);
        header('X-Frame-Options: SAMEORIGIN');
        header('X-Content-Type-Options: nosniff');
        header('X-Robots-Tag: noindex, noarchive, nosnippet');
        header('Cross-Origin-Resource-Policy: same-origin');
        header('Referrer-Policy: no-referrer');
        header('Cache-Control: no-store, no-cache, must-revalidate, private');
        header('Pragma: no-cache');
        header('Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()');
        header('Vary: Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
        if ($isHttps) {
            header('Strict-Transport-Security: max-age=300');
        }
    }

    public static function checkFetchMetadata(array $allowedSites = ['same-origin'], ?string $requiredDest = null): bool
    {
        header('Vary: Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
        $site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? null;
        $dest = $_SERVER['HTTP_SEC_FETCH_DEST'] ?? null;

        if (is_string($site) && $site !== '' && !in_array($site, $allowedSites, true)) {
            return false;
        }
        if ($requiredDest !== null && is_string($dest) && $dest !== '' && $dest !== $requiredDest) {
            return false;
        }
        return true;
    }

    public static function isSameHostOrigin(): bool
    {
        $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
        if ($host === '') {
            return false;
        }
        $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
        if (is_string($origin) && $origin !== '') {
            $parsed = parse_url($origin);
            if (!is_array($parsed) || empty($parsed['host'])) {
                return false;
            }
            $originHost = $parsed['host'] . (isset($parsed['port']) ? ':' . $parsed['port'] : '');
            return strcasecmp($originHost, $host) === 0;
        }
        $referer = $_SERVER['HTTP_REFERER'] ?? null;
        if (is_string($referer) && $referer !== '') {
            $parsed = parse_url($referer);
            if (!is_array($parsed) || empty($parsed['host'])) {
                return false;
            }
            $refHost = $parsed['host'] . (isset($parsed['port']) ? ':' . $parsed['port'] : '');
            return strcasecmp($refHost, $host) === 0;
        }
        return true;
    }
}
