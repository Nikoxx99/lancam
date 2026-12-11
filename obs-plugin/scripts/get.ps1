<#
.SYNOPSIS
  Downloads the latest LanCam plugin for OBS and installs it. No admin rights needed.

.EXAMPLE
  irm https://raw.githubusercontent.com/Nikoxx99/lancam/main/obs-plugin/scripts/get.ps1 | iex
#>
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$headers = @{ "User-Agent" = "lancam-obs-installer" }
$releases = Invoke-RestMethod -Uri "https://api.github.com/repos/Nikoxx99/lancam/releases" -Headers $headers
$release = $releases | Where-Object { $_.tag_name -like "obs-v*" -and -not $_.draft -and -not $_.prerelease } | Select-Object -First 1
if (-not $release) { throw "No LanCam OBS release found." }
$asset = $release.assets | Where-Object { $_.name -eq "lancam-obs-windows-x64.zip" } | Select-Object -First 1
if (-not $asset) { throw "Release $($release.tag_name) has no lancam-obs-windows-x64.zip." }

$tmp = Join-Path $env:TEMP ("lancam-obs-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force $tmp | Out-Null
try {
    $zip = Join-Path $tmp "lancam-obs.zip"
    Write-Host "Downloading LanCam for OBS $($release.tag_name)"
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zip -UseBasicParsing -Headers $headers
    if ($asset.digest -like "sha256:*" -and "sha256:$((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash)" -ne $asset.digest) {
        throw "The downloaded ZIP does not match the release SHA-256. Download it again."
    }
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    & (Join-Path $tmp "install.ps1") -From (Join-Path $tmp "lancam")
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
