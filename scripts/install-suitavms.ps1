param(
    [string]$SuitaRoot = "C:\SuitaVMS",
    [string]$AppName = "AMVIL GAMES"
)

$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$appsDir = Join-Path $SuitaRoot "Apps"
$appRoot = Join-Path $appsDir $AppName
$codDir = Join-Path $appRoot "cod"
$filesDir = Join-Path $appRoot "fisiere"
$backupsDir = Join-Path $appRoot "copii"
$logsDir = Join-Path $appRoot "jurnale"

foreach ($dir in @($appRoot, $codDir, $filesDir, $backupsDir, $logsDir, (Join-Path $codDir "assets"), (Join-Path $codDir "src"), (Join-Path $codDir "games-demo"), (Join-Path $filesDir "vault"), (Join-Path $filesDir "config"), (Join-Path $filesDir "data"))) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
}

# 1. Manifest LayoutVersion 2 pentru Suita AMVIL
$aplicatieJson = @{
    name    = $AppName
    code    = "cod"
    files   = "fisiere"
    backups = "copii"
    logs    = "jurnale"
    created = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
} | ConvertTo-Json -Depth 3

$appManifestPath = Join-Path $appRoot "aplicatie.json"
if (-not (Test-Path $appManifestPath)) {
    [System.IO.File]::WriteAllText($appManifestPath, $aplicatieJson, (New-Object System.Text.UTF8Encoding($false)))
}

# 2. Copiază codul PHP, asset-urile UI și jocurile demo protejate prin .htaccess
Copy-Item -Path (Join-Path $repoRoot "suita-php\*") -Destination $codDir -Recurse -Force
Copy-Item -Path (Join-Path $repoRoot "suita-php\.htaccess") -Destination (Join-Path $codDir ".htaccess") -Force
Copy-Item -Path (Join-Path $repoRoot "suita-php\src\.htaccess") -Destination (Join-Path $codDir "src\.htaccess") -Force
Copy-Item -Path (Join-Path $repoRoot "public\*") -Destination (Join-Path $codDir "assets") -Force
Copy-Item -Path (Join-Path $repoRoot "games-demo\*.json") -Destination (Join-Path $codDir "games-demo") -Force
"Require all denied`n" | Set-Content -Path (Join-Path $codDir "games-demo\.htaccess") -Encoding Ascii

# 3. Generează logo.png (256x256) folosind PHP GD din SuitaVMS dacă lipsește
$phpExe = Join-Path $SuitaRoot "Server\php\php.exe"
$logoPath = Join-Path $codDir "logo.png"
if ((Test-Path $phpExe) -and -not (Test-Path $logoPath)) {
    $phpGen = @'
$im = imagecreatetruecolor(256, 256);
imagesavealpha($im, true);
imagealphablending($im, false);
$trans = imagecolorallocatealpha($im, 0, 0, 0, 127);
imagefilledrectangle($im, 0, 0, 255, 255, $trans);
imagealphablending($im, true);
$bg = imagecolorallocate($im, 20, 14, 48);
$ring = imagecolorallocate($im, 56, 189, 248);
$body = imagecolorallocate($im, 255, 209, 102);
$eye = imagecolorallocate($im, 18, 14, 41);
imagefilledellipse($im, 128, 128, 236, 236, $bg);
imagesetthickness($im, 8);
imagearc($im, 128, 128, 224, 224, 0, 360, $ring);
imagefilledrectangle($im, 64, 92, 192, 166, $body);
imagefilledellipse($im, 64, 129, 44, 74, $body);
imagefilledellipse($im, 192, 129, 44, 74, $body);
imagefilledellipse($im, 92, 122, 22, 22, $eye);
imagefilledellipse($im, 164, 122, 22, 22, $eye);
imagefilledrectangle($im, 122, 114, 134, 144, $eye);
imagefilledrectangle($im, 113, 123, 143, 135, $eye);
imagepng($im, $argv[1]);
'@
    & $phpExe -r $phpGen $logoPath
}

# 4. Înregistrează în C:\SuitaVMS\Portal\apps.json (păstrând aplicațiile existente)
$portalAppsPath = Join-Path $SuitaRoot "Portal\apps.json"
if (Test-Path $portalAppsPath) {
    $appsRaw = Get-Content -Path $portalAppsPath -Raw -Encoding UTF8
    $appsObj = $appsRaw | ConvertFrom-Json
    $desc = "Portal arcade gen Friv cu streaming izolat " + [char]0x0219 + "i vault criptat f" + [char]0x0103 + "r" + [char]0x0103 + " desc" + [char]0x0103 + "rcare direct" + [char]0x0103 + "."
    $entry = [PSCustomObject]@{
        title       = $AppName
        path        = "cod"
        description = $desc
        tags        = @("Arcade", "Protejat")
        logo        = "logo.png"
    }
    if ($appsObj.PSObject.Properties.Name -contains $AppName) {
        $appsObj.$AppName = $entry
    } else {
        $appsObj | Add-Member -MemberType NoteProperty -Name $AppName -Value $entry
    }
    $updatedJson = $appsObj | ConvertTo-Json -Depth 5
    [System.IO.File]::WriteAllText($portalAppsPath, $updatedJson, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host "AMVIL GAMES instalat cu succes în $appRoot"
