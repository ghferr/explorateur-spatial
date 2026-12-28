# Installe l'application sur les appareils reliés par adb, jamais pendant qu'on s'en sert : Android la fermerait en plein vol,
# ce qui ressemble à un plantage (NonReg.md). Usage : installer.ps1 [-Verifier] (dire seulement l'état des appareils)
param([switch]$Verifier)
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$apk = "$HOME\.builds\ExplorateurSpatial\ExplorateurSpatial.apk"
$app = 'fr.clartesolutions.explorateurspatial'
$vus = @{}; $attente = 0
foreach ($ligne in (& $adb devices | Select-String "`tdevice$")) {
    $id = ($ligne.Line -split "`t")[0]
    $serie = "$(& $adb -s $id shell getprop ro.serialno)".Trim()
    if ($vus[$serie]) { continue }   # le même appareil en USB et en Wi-Fi
    $vus[$serie] = $true
    $modele = "$(& $adb -s $id shell getprop ro.product.model)".Trim()
    $activites = & $adb -s $id shell dumpsys activity activities
    if (-not $activites) { Write-Output "$modele : état inconnu, rien d'installé"; $attente++; continue }
    if ($activites | Select-String 'ResumedActivity' | Select-String -SimpleMatch $app) { Write-Output "$modele : application en cours d'utilisation, rien d'installé"; $attente++; continue }
    if ($Verifier) { Write-Output "$modele : libre"; continue }
    $r = & $adb -s $id install -r $apk | Select-Object -Last 1
    $version = "$(& $adb -s $id shell dumpsys package $app | Select-String versionName | Select-Object -First 1)".Trim()
    Write-Output "$modele : $r, $version"
}
if (-not $vus.Count) { Write-Output 'Aucun appareil relié'; exit 1 }
if ($attente) { exit 2 }
