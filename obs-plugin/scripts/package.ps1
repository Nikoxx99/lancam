# Run after cmake --install. Both packages use the same staged files.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$stage = Join-Path $root "dist"
$build = Join-Path $root "build"
$name = "lancam-obs-windows-x64"
$zip = Join-Path $root "$name.zip"
$exe = Join-Path $build "$name.exe"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$icon = Join-Path $root "..\brand\png\lancam.ico"

$version = Select-String -Path (Join-Path $build "CMakeCache.txt") -Pattern '^CMAKE_PROJECT_VERSION:STATIC=(\d+\.\d+\.\d+)$'
if (-not $version) { throw "Missing plugin version in CMakeCache.txt" }
$metadata = Join-Path $build "version.cs"
Set-Content -Path $metadata -Encoding ascii -Value ('[assembly: System.Reflection.AssemblyVersion("{0}")]' -f $version.Matches[0].Groups[1].Value)

$dll = Join-Path $stage "lancam\lancam.dll"
$locales = Get-ChildItem -LiteralPath (Join-Path $stage "lancam\data\locale") -Filter "*.ini" -File
if (-not $locales) { throw "Missing OBS locale files" }
$resources = foreach ($file in $locales) { "/resource:$($file.FullName),$($file.Name)" }
& $csc /nologo /target:winexe /platform:x64 /optimize+ /warnaserror /codepage:65001 `
    "/out:$exe" "/win32icon:$icon" "/win32manifest:$PSScriptRoot\installer.manifest" `
    "/resource:$dll,lancam.dll" @resources $metadata "$PSScriptRoot\installer.cs"
if ($LASTEXITCODE -ne 0) { throw "Installer compilation failed" }

Copy-Item -LiteralPath (Join-Path $PSScriptRoot "install.ps1") -Destination $stage -Force
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip -Force
Get-FileHash -Algorithm SHA256 -LiteralPath $exe, $zip
