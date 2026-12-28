<#
Prépare le zip à transmettre : application Windows autonome (.NET compris), site/, mode d'emploi et licences.
Préparation dans ~/.builds/ExplorateurSpatial/pc-zip/, zip posé sur le bureau. Usage : powershell -File outils\zip-pc.ps1
#>
$ErrorActionPreference = 'Stop'
$projet = Split-Path $PSScriptRoot -Parent
$base = Join-Path $HOME '.builds\ExplorateurSpatial\pc-zip'
$dossier = Join-Path $base 'ExplorateurSpatial'
$cache = Join-Path $HOME '.nuget\packages'
$csproj = Join-Path $projet 'pc\ExplorateurSpatial.csproj'
$version = ([xml](Get-Content $csproj -Raw)).Project.PropertyGroup.Version

# .NET vient du cache NuGet local : aucune source en ligne n'est interrogée.
$net = (Get-ChildItem (Join-Path $cache 'microsoft.windowsdesktop.app.runtime.win-x64') -Directory -Filter '8.0.*' | Sort-Object { [version]$_.Name } | Select-Object -Last 1).Name
if (-not $net) { throw 'Environnement .NET 8 absent du cache NuGet.' }
dotnet publish $csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true "-p:NetEmbarque=$net" -p:PublishDocumentationFiles=false -p:PublishReferencesDocumentationFiles=false -o $dossier --nologo -v quiet --source $cache
if ($LASTEXITCODE) { throw 'La construction a échoué.' }
robocopy (Join-Path $projet 'site') (Join-Path $dossier 'site') /MIR /MT:8 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'La copie du site a échoué.' }

Copy-Item (Join-Path $projet 'pc\LISEZMOI-PC.txt') (Join-Path $dossier 'LISEZMOI.txt')
foreach ($n in 'LICENSE', 'CREDITS.md') { foreach ($d in 'public', '.') { $p = Join-Path $projet "$d\$n"; if (Test-Path $p) { Copy-Item $p (Join-Path $dossier ([IO.Path]::GetFileNameWithoutExtension($n) + '.txt')); break } } } # public\ ici, à la racine du dépôt publié
$licences = New-Item -ItemType Directory -Force (Join-Path $dossier 'licences')
$pack = Join-Path $cache "microsoft.netcore.app.runtime.win-x64\$net"
Copy-Item (Join-Path $pack 'LICENSE.TXT') (Join-Path $licences 'dotnet-licence.txt')
Copy-Item (Join-Path $pack 'THIRD-PARTY-NOTICES.TXT') (Join-Path $licences 'dotnet-tiers.txt')
$web = Join-Path $cache 'microsoft.web.webview2\1.0.4314.35'
Copy-Item (Join-Path $web 'LICENSE.txt') (Join-Path $licences 'webview2-licence.txt')
Copy-Item (Join-Path $web 'NOTICE.txt') (Join-Path $licences 'webview2-tiers.txt')

$zip = Join-Path ([Environment]::GetFolderPath('Desktop')) "ExplorateurSpatial-$version-Windows.zip"
& "$env:SystemRoot\System32\tar.exe" -a -c -f $zip -C $base ExplorateurSpatial
if ($LASTEXITCODE) { throw 'La création du zip a échoué.' }
'{0} ({1:n0} Mo, .NET {2})' -f $zip, ((Get-Item $zip).Length / 1MB), $net
exit 0
