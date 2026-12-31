<?php
declare(strict_types=1);

final class GamesVault
{
    private string $demoDir;
    private string $vaultDir;
    private string $vaultKeyHex;
    private bool $includeDemoGames;
    /** @var array<string, array{meta: array<string, mixed>, source: string, path: string}> */
    private array $entries = [];

    public function __construct(string $demoDir, string $vaultDir, string $vaultKeyHex = '', bool $includeDemoGames = true)
    {
        $this->demoDir = $demoDir;
        $this->vaultDir = $vaultDir;
        $this->vaultKeyHex = trim($vaultKeyHex);
        $this->includeDemoGames = $includeDemoGames;
        $this->reload();
    }

    public function reload(): void
    {
        $this->entries = [];

        if ($this->includeDemoGames && is_dir($this->demoDir)) {
            $files = scandir($this->demoDir) ?: [];
            sort($files);
            foreach ($files as $file) {
                if (!str_ends_with($file, '.json')) {
                    continue;
                }
                $full = $this->demoDir . DIRECTORY_SEPARATOR . $file;
                if (!is_file($full)) {
                    continue;
                }
                try {
                    $bundle = VaultCrypto::validateGameBundle(json_decode((string) file_get_contents($full), true));
                    $this->entries[$bundle['id']] = [
                        'meta' => $this->pickMeta($bundle, 'demo'),
                        'source' => 'demo',
                        'path' => $full,
                    ];
                } catch (Throwable) {
                    // Ignoră pachete invalide
                }
            }
        }

        if ($this->vaultKeyHex !== '' && is_dir($this->vaultDir)) {
            $files = scandir($this->vaultDir) ?: [];
            sort($files);
            foreach ($files as $file) {
                if (!str_ends_with($file, '.game.enc')) {
                    continue;
                }
                $id = substr($file, 0, -strlen('.game.enc'));
                if (!preg_match('/^[a-z0-9][a-z0-9-]{1,47}$/', $id)) {
                    continue;
                }
                $full = $this->vaultDir . DIRECTORY_SEPARATOR . $file;
                if (!is_file($full)) {
                    continue;
                }
                try {
                    $raw = (string) file_get_contents($full);
                    $bundle = VaultCrypto::decryptGameBundle($raw, $this->vaultKeyHex, $id);
                    $this->entries[$bundle['id']] = [
                        'meta' => $this->pickMeta($bundle, 'vault'),
                        'source' => 'vault',
                        'path' => $full,
                    ];
                } catch (Throwable) {
                    // Ignoră pachete corupte / altă cheie
                }
            }
        }
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listCatalog(): array
    {
        $list = array_map(static fn(array $e): array => $e['meta'], array_values($this->entries));
        usort($list, static fn(array $a, array $b): int => ((int) !empty($b['featured'])) <=> ((int) !empty($a['featured'])));
        return $list;
    }

    public function hasGame(string $id): bool
    {
        return preg_match('/^[a-z0-9][a-z0-9-]{1,47}$/', $id) === 1 && isset($this->entries[$id]);
    }

    /**
     * @return array<string, mixed>
     */
    public function loadPlayableGame(string $id): array
    {
        if (!$this->hasGame($id)) {
            throw new RuntimeException('Joc inexistent.');
        }
        $entry = $this->entries[$id];
        if ($entry['source'] === 'vault') {
            $raw = (string) file_get_contents($entry['path']);
            return VaultCrypto::decryptGameBundle($raw, $this->vaultKeyHex, $id);
        }
        return VaultCrypto::validateGameBundle(json_decode((string) file_get_contents($entry['path']), true));
    }

    /**
     * @param array<string, mixed> $bundle
     * @return array<string, mixed>
     */
    private function pickMeta(array $bundle, string $source): array
    {
        return [
            'id' => $bundle['id'],
            'title' => $bundle['title'],
            'category' => $bundle['category'],
            'accent' => $bundle['accent'],
            'description' => $bundle['description'],
            'controls' => $bundle['controls'],
            'featured' => $bundle['featured'],
            'icon' => $bundle['icon'],
            'protectedSource' => $source === 'vault' ? 'encrypted-vault' : 'streamed-module',
        ];
    }
}
