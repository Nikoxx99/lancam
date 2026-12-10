<#
.SYNOPSIS
  Builds the LanCam OBS plugin and, with -Install, copies it to OBS's plugin folder.

.DESCRIPTION
  Downloads (once, into obs-plugin/.deps) the libobs headers of the target OBS version and
  the matching obs-deps FFmpeg, then configures and builds with CMake + Ninja + MSVC.
  Run it from a shell where cl.exe is on PATH (a "Developer PowerShell", or after the
  setup_x64.bat of a portable MSVC). -Package writes a zip ready to publish.
#>
param(
    [string]$ObsVersion = "33.0.3",
    [string]$ObsDepsVersion = "2026-10-23",
    [string]$Config = "RelWithDebInfo",
    [switch]$Install,
    [switch]$Package
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$deps = Join-Path $root ".deps"
$build = Join-Path $root "build"
New-Item -ItemType Directory -Force $deps | Out-Null

if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
    throw "cl.exe is not on PATH. Open a Developer PowerShell (or run a portable MSVC setup_x64.bat) first."
}

$obsSrc = Join-Path $deps "obs-studio"
$stamp = Join-Path $obsSrc ".lancam-version"
if (-not (Test-Path $stamp) -or (Get-Content $stamp) -ne $ObsVersion) {
    Write-Host "Fetching libobs headers $ObsVersion"
    if (Test-Path $obsSrc) { Remove-Item -Recurse -Force $obsSrc }
    git clone --quiet --depth 1 --branch $ObsVersion --filter=blob:none --sparse https://github.com/obsproject/obs-studio.git $obsSrc
    if ($LASTEXITCODE -ne 0) { throw "git clone failed" }
    git -C $obsSrc sparse-checkout set libobs
    if ($LASTEXITCODE -ne 0) { throw "sparse-checkout failed" }
    Set-Content -Path $stamp -Value $ObsVersion -Encoding ascii
}

$obsDeps = Join-Path $deps "obs-deps"
$depsStamp = Join-Path $obsDeps ".lancam-version"
if (-not (Test-Path $depsStamp) -or (Get-Content $depsStamp) -ne $ObsDepsVersion) {
    Write-Host "Fetching obs-deps $ObsDepsVersion (FFmpeg)"
    if (Test-Path $obsDeps) { Remove-Item -Recurse -Force $obsDeps }
    New-Item -ItemType Directory -Force $obsDeps | Out-Null
    $zip = Join-Path $deps "obs-deps.zip"
    $url = "https://github.com/obsproject/obs-deps/releases/download/$ObsDepsVersion/windows-deps-$ObsDepsVersion-x64.zip"
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
    Expand-Archive -Path $zip -DestinationPath $obsDeps -Force
    Remove-Item $zip
    Set-Content -Path $depsStamp -Value $ObsDepsVersion -Encoding ascii
}

$generator = if (Get-Command ninja -ErrorAction SilentlyContinue) { "Ninja" } else { "NMake Makefiles" }
cmake -S $root -B $build -G $generator "-DCMAKE_BUILD_TYPE=$Config" "-DOBS_SOURCE_DIR=$obsSrc" "-DOBS_DEPS_DIR=$obsDeps"
if ($LASTEXITCODE -ne 0) { throw "cmake configure failed" }
cmake --build $build
if ($LASTEXITCODE -ne 0) { throw "build failed" }

$stage = Join-Path $root "dist"
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
cmake --install $build --prefix $stage
if ($LASTEXITCODE -ne 0) { throw "staging failed" }

if ($Package) {
    Copy-Item (Join-Path $PSScriptRoot "install.ps1") (Join-Path $stage "install.ps1")
    # Stable name so releases/latest links and scripts/get.ps1 never change.
    $zipOut = Join-Path $root "lancam-obs-windows-x64.zip"
    if (Test-Path $zipOut) { Remove-Item $zipOut }
    Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zipOut
    Write-Host "Package: $zipOut"
}

if ($Install) {
    & (Join-Path $PSScriptRoot "install.ps1") -From (Join-Path $stage "lancam")
}
