<#
.SYNOPSIS
  Installs the LanCam plugin for OBS Studio 32 or newer.

.DESCRIPTION
  Copies the "lancam" folder to C:\ProgramData\obs-studio\plugins\lancam. Close OBS first.
  Run it from the unzipped release: powershell -ExecutionPolicy Bypass -File install.ps1
#>
param(
    [string]$From = (Join-Path $PSScriptRoot "lancam")
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path (Join-Path $From "lancam.dll"))) {
    throw "lancam.dll not found in $From"
}
if (Get-Process obs64 -ErrorAction SilentlyContinue) {
    throw "OBS is open. Close it and run this again."
}

$target = Join-Path $env:ProgramData "obs-studio\plugins\lancam"
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item -Path (Join-Path $From "*") -Destination $target -Recurse -Force
Write-Host "LanCam installed in $target"
Write-Host "Open OBS > Sources > + > iPhone (LanCam)."
