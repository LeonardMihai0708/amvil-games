<?php
declare(strict_types=1);

final class VaultCrypto
{
    private const MAGIC = 'FRIVENC1';
    private const IV_BYTES = 12;
    private const TAG_BYTES = 16;

    public static function parseKey(string $hexKey): string
    {
        $cleaned = trim($hexKey);
        if (!preg_match('/^[0-9a-fA-F]{64}$/', $cleaned)) {
            throw new RuntimeException('Cheia AES-256 trebuie să aibă 64 caractere hex.');
        }
        $bin = hex2bin($cleaned);
        if ($bin === false || strlen($bin) !== 32) {
            throw new RuntimeException('Cheie hex invalidă.');
        }
        return $bin;
    }

    /**
     * @param mixed $bundle
     * @return array<string, mixed>
     */
    public static function validateGameBundle(mixed $bundle): array
    {
        if (!is_array($bundle)) {
            throw new RuntimeException('Pachetul de joc trebuie să fie un obiect JSON.');
        }
        $id = $bundle['id'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-z0-9][a-z0-9-]{1,47}$/', $id)) {
            throw new RuntimeException('ID joc invalid.');
        }
        $title = $bundle['title'] ?? null;
        if (!is_string($title) || trim($title) === '' || strlen($title) > 80) {
            throw new RuntimeException('Titlu joc invalid.');
        }
        $js = $bundle['js'] ?? null;
        if (!is_string($js) || $js === '') {
            throw new RuntimeException('Cod JS lipsă.');
        }

        $allowedCats = ['arcade', 'puzzle', 'action', 'reflex'];
        $cat = is_string($bundle['category'] ?? null) && in_array($bundle['category'], $allowedCats, true)
            ? $bundle['category']
            : 'arcade';

        $allowedAccents = ['cyan', 'coral', 'lime', 'amber', 'violet', 'pink'];
        $accent = is_string($bundle['accent'] ?? null) && in_array($bundle['accent'], $allowedAccents, true)
            ? $bundle['accent']
            : 'cyan';

        return [
            'id' => $id,
            'title' => trim($title),
            'category' => $cat,
            'accent' => $accent,
            'description' => is_string($bundle['description'] ?? null) ? mb_substr($bundle['description'], 0, 240) : '',
            'controls' => is_string($bundle['controls'] ?? null) ? mb_substr($bundle['controls'], 0, 140) : '',
            'featured' => (bool) ($bundle['featured'] ?? false),
            'icon' => is_array($bundle['icon'] ?? null) ? $bundle['icon'] : null,
            'html' => is_string($bundle['html'] ?? null) ? $bundle['html'] : '<canvas id="c"></canvas>',
            'css' => is_string($bundle['css'] ?? null) ? $bundle['css'] : '',
            'js' => $js,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function decryptGameBundle(string $rawBuffer, string $hexKey, string $expectedId): array
    {
        $minLen = strlen(self::MAGIC) + self::IV_BYTES + self::TAG_BYTES + 1;
        if (strlen($rawBuffer) < $minLen) {
            throw new RuntimeException('Fișier .game.enc corupt sau trunchiat.');
        }
        if (!preg_match('/^[a-z0-9][a-z0-9-]{1,47}$/', $expectedId)) {
            throw new RuntimeException('ID joc invalid.');
        }
        if (substr($rawBuffer, 0, 8) !== self::MAGIC) {
            throw new RuntimeException('Antet invalid pentru pachetul criptat.');
        }

        $key = self::parseKey($hexKey);
        $iv = substr($rawBuffer, 8, self::IV_BYTES);
        $tag = substr($rawBuffer, 8 + self::IV_BYTES, self::TAG_BYTES);
        $ciphertext = substr($rawBuffer, 8 + self::IV_BYTES + self::TAG_BYTES);

        $compressed = openssl_decrypt(
            $ciphertext,
            'aes-256-gcm',
            $key,
            OPENSSL_RAW_DATA,
            $iv,
            $tag,
            'friv-game-v1:' . $expectedId
        );
        if ($compressed === false) {
            throw new RuntimeException('Decriptare eșuată sau pachet modificat.');
        }

        $json = gzdecode($compressed);
        if ($json === false) {
            throw new RuntimeException('Decompresie eșuată.');
        }

        $decoded = json_decode($json, true);
        $bundle = self::validateGameBundle($decoded);
        if ($bundle['id'] !== $expectedId) {
            throw new RuntimeException('Nepotrivire ID joc.');
        }
        return $bundle;
    }
}
