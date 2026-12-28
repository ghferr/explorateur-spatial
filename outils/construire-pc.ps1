<#
Construit l'application Windows dans ~/.builds/ExplorateurSpatial/pc/ et pose un raccourci sur le bureau.
Refuse si elle est ouverte. Usage : powershell -File outils\construire-pc.ps1
#>
$ErrorActionPreference = 'Stop'
$projet = Split-Path $PSScriptRoot -Parent
$sortie = Join-Path $HOME '.builds\ExplorateurSpatial\pc'
$exe = Join-Path $sortie 'ExplorateurSpatial.exe'
if (Get-Process ExplorateurSpatial -ErrorAction SilentlyContinue) { Write-Output "Application ouverte : fermez-la d'abord."; exit 2 }

# Le composant WebView2 est déjà dans le cache NuGet : aucune source en ligne n'est interrogée.
$cache = Join-Path $HOME '.nuget\packages'
dotnet publish (Join-Path $projet 'pc\ExplorateurSpatial.csproj') -c Release -o $sortie --nologo -v quiet --source $cache
if ($LASTEXITCODE) { throw 'La construction a échoué.' }
robocopy (Join-Path $projet 'site') (Join-Path $sortie 'site') /MIR /MT:8 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'La copie du site a échoué.' }

$raccourci = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Explorateur spatial.lnk'))
$raccourci.TargetPath = $exe
$raccourci.WorkingDirectory = $sortie
$raccourci.IconLocation = "$exe,0"
$raccourci.Save()
'{0} ({1:n0} Mo)' -f $exe, ((Get-ChildItem $sortie -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)
exit 0
