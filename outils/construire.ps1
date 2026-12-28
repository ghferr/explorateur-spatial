<#
Construit l'APK signé dans ~/.builds/ExplorateurSpatial/ ; -Installer le pose sur les appareils joignables par adb (installer.ps1).
  powershell -File outils\construire.ps1 [-Installer]
#>
param([switch]$Installer)
$ErrorActionPreference = 'Stop'
$projet = Split-Path $PSScriptRoot -Parent
$sorties = Join-Path $HOME '.builds\ExplorateurSpatial'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
Push-Location (Join-Path $projet 'android')
try {
    & .\gradlew.bat --project-cache-dir "$sorties\gradle" -q :app:assembleRelease
    if ($LASTEXITCODE) { throw 'La construction a échoué.' }
} finally { Pop-Location }
$apk = Join-Path $sorties 'ExplorateurSpatial.apk'
Copy-Item (Join-Path $sorties 'android\app\outputs\apk\release\app-release.apk') $apk -Force
'{0} ({1:n0} Mo)' -f $apk, ((Get-Item $apk).Length / 1MB)
if ($Installer) { & (Join-Path $PSScriptRoot 'installer.ps1'); exit $LASTEXITCODE }
