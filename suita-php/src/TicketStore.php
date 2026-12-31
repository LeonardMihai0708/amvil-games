<?php
declare(strict_types=1);

final class TicketStore
{
    private SQLite3 $db;
    private string $secret;
    private int $ticketTtlMs;

    public function __construct(string $dbPath, string $secret, int $ticketTtlMs = 20000)
    {
        $this->secret = $secret;
        $this->ticketTtlMs = $ticketTtlMs;
        $this->db = new SQLite3($dbPath);
        $this->db->busyTimeout(3000);
        $this->db->exec('PRAGMA journal_mode = WAL;');
        $this->db->exec(
            'CREATE TABLE IF NOT EXISTS tickets (
                jti TEXT PRIMARY KEY,
                exp INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS rate_limits (
                bucket TEXT PRIMARY KEY,
                count INTEGER NOT NULL,
                reset_at INTEGER NOT NULL
            );'
        );
    }

    private static function b64UrlEncode(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    private static function b64UrlDecode(string $str): string|false
    {
        $pad = strlen($str) % 4;
        if ($pad > 0) {
            $str .= str_repeat('=', 4 - $pad);
        }
        return base64_decode(strtr($str, '-_', '+/'), true);
    }

    private function sign(string $payloadB64): string
    {
        return self::b64UrlEncode(hash_hmac('sha256', $payloadB64, $this->secret, true));
    }

    private function verify(string $payloadB64, string $sigB64): bool
    {
        if ($payloadB64 === '' || $sigB64 === '') {
            return false;
        }
        return hash_equals($this->sign($payloadB64), $sigB64);
    }

    /**
     * @return array{sid: string, cookieValue: string}
     */
    public function createSignedSession(): array
    {
        $sid = self::b64UrlEncode(random_bytes(24));
        $sig = $this->sign($sid);
        return ['sid' => $sid, 'cookieValue' => $sid . '.' . $sig];
    }

    public function readVerifiedSession(?string $rawCookieValue): ?string
    {
        if (!is_string($rawCookieValue) || $rawCookieValue === '') {
            return null;
        }
        $dot = strpos($rawCookieValue, '.');
        if ($dot === false || $dot <= 0) {
            return null;
        }
        $sid = substr($rawCookieValue, 0, $dot);
        $sig = substr($rawCookieValue, $dot + 1);
        if (!preg_match('/^[A-Za-z0-9_-]{16,64}$/', $sid)) {
            return null;
        }
        return $this->verify($sid, $sig) ? $sid : null;
    }

    public function checkRateLimit(string $bucket, int $windowSec = 60, int $maxReq = 45): array
    {
        $now = time();
        $stmt = $this->db->prepare('SELECT count, reset_at FROM rate_limits WHERE bucket = :b');
        $stmt->bindValue(':b', $bucket, SQLITE3_TEXT);
        $res = $stmt->execute();
        $row = $res ? $res->fetchArray(SQLITE3_ASSOC) : false;

        if (!$row || (int) $row['reset_at'] <= $now) {
            $resetAt = $now + $windowSec;
            $up = $this->db->prepare(
                'INSERT INTO rate_limits (bucket, count, reset_at) VALUES (:b, 1, :r)
                 ON CONFLICT(bucket) DO UPDATE SET count = 1, reset_at = :r'
            );
            $up->bindValue(':b', $bucket, SQLITE3_TEXT);
            $up->bindValue(':r', $resetAt, SQLITE3_INTEGER);
            $up->execute();
            return ['allowed' => true, 'retryAfterSec' => 0];
        }

        $count = (int) $row['count'];
        $resetAt = (int) $row['reset_at'];
        if ($count >= $maxReq) {
            return ['allowed' => false, 'retryAfterSec' => max(1, $resetAt - $now)];
        }

        $inc = $this->db->prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket = :b');
        $inc->bindValue(':b', $bucket, SQLITE3_TEXT);
        $inc->execute();
        return ['allowed' => true, 'retryAfterSec' => 0];
    }

    /**
     * @return array{ticket: string, expiresAt: int}
     */
    public function mintPlaybackTicket(string $gameId, string $sid, string $userAgent): array
    {
        $nowMs = (int) round(microtime(true) * 1000);
        // Curățare periodică a ticket-urilor expirate
        $clean = $this->db->prepare('DELETE FROM tickets WHERE exp <= :now');
        $clean->bindValue(':now', $nowMs, SQLITE3_INTEGER);
        $clean->execute();

        $jti = self::b64UrlEncode(random_bytes(16));
        $exp = $nowMs + $this->ticketTtlMs;

        $ins = $this->db->prepare('INSERT INTO tickets (jti, exp) VALUES (:jti, :exp)');
        $ins->bindValue(':jti', $jti, SQLITE3_TEXT);
        $ins->bindValue(':exp', $exp, SQLITE3_INTEGER);
        $ins->execute();

        $payload = [
            'jti' => $jti,
            'gid' => $gameId,
            'sh' => self::b64UrlEncode(hash('sha256', $sid, true)),
            'ua' => self::b64UrlEncode(hash('sha256', $userAgent, true)),
            'exp' => $exp,
        ];
        $payloadB64 = self::b64UrlEncode((string) json_encode($payload, JSON_UNESCAPED_SLASHES));
        $sig = $this->sign($payloadB64);

        return ['ticket' => $payloadB64 . '.' . $sig, 'expiresAt' => $exp];
    }

    /**
     * @return array{ok: bool, gameId?: string, reason?: string}
     */
    public function consumePlaybackTicket(string $ticket, string $userAgent): array
    {
        if ($ticket === '' || strlen($ticket) > 1024) {
            return ['ok' => false, 'reason' => 'invalid_format'];
        }
        $dot = strpos($ticket, '.');
        if ($dot === false || $dot <= 0) {
            return ['ok' => false, 'reason' => 'invalid_format'];
        }
        $payloadB64 = substr($ticket, 0, $dot);
        $sigB64 = substr($ticket, $dot + 1);

        if (!$this->verify($payloadB64, $sigB64)) {
            return ['ok' => false, 'reason' => 'bad_signature'];
        }

        $json = self::b64UrlDecode($payloadB64);
        if ($json === false) {
            return ['ok' => false, 'reason' => 'bad_payload'];
        }
        $payload = json_decode($json, true);
        if (!is_array($payload) || !is_string($payload['jti'] ?? null) || !is_string($payload['gid'] ?? null) || !is_int($payload['exp'] ?? null)) {
            return ['ok' => false, 'reason' => 'bad_claims'];
        }

        $nowMs = (int) round(microtime(true) * 1000);
        if ($payload['exp'] <= $nowMs) {
            $del = $this->db->prepare('DELETE FROM tickets WHERE jti = :jti');
            $del->bindValue(':jti', $payload['jti'], SQLITE3_TEXT);
            $del->execute();
            return ['ok' => false, 'reason' => 'expired'];
        }

        $uaHash = self::b64UrlEncode(hash('sha256', $userAgent, true));
        if (!hash_equals((string) ($payload['ua'] ?? ''), $uaHash)) {
            return ['ok' => false, 'reason' => 'client_mismatch'];
        }

        // Consumare atomică în SQLite: doar prima cerere reușește
        $consume = $this->db->prepare('DELETE FROM tickets WHERE jti = :jti AND exp > :now');
        $consume->bindValue(':jti', $payload['jti'], SQLITE3_TEXT);
        $consume->bindValue(':now', $nowMs, SQLITE3_INTEGER);
        $consume->execute();

        if ($this->db->changes() !== 1) {
            return ['ok' => false, 'reason' => 'already_consumed'];
        }

        return ['ok' => true, 'gameId' => $payload['gid']];
    }
}
