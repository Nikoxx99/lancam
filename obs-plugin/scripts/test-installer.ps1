# Load the packaged EXE in Windows PowerShell and exercise its actual payload in a sandbox.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$build = (Resolve-Path -LiteralPath (Join-Path $root "build")).Path
$sandbox = Join-Path $build ("test installer " + [guid]::NewGuid().ToString("N"))
$target = Join-Path $sandbox "obs-studio\plugins\lancam"
$dll = Join-Path $target "lancam.dll"
$locale = Join-Path $target "data\locale\es-ES.ini"
$exe = Join-Path $build "lancam-obs-windows-x64.exe"
$installer = [Reflection.Assembly]::LoadFile($exe).GetType("Installer", $true)

function Assert-PluginPayload {
    $source = Join-Path $sandbox "zip\lancam"
    foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse) {
        $relative = $file.FullName.Substring($source.Length + 1)
        $installed = Join-Path $target $relative
        if ((Get-FileHash -LiteralPath $installed).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
            throw "Different file in EXE and ZIP: $relative"
        }
    }
}

function Get-LocaleSignature($name) {
    $path = Join-Path $target "data\locale\$name.ini"
    foreach ($line in Get-Content -LiteralPath $path -Encoding UTF8) {
        if ($line -notmatch '^([^=]+)="(.+)"$') { throw "Invalid translation in $name.ini at $line" }
        # The C code passes the same printf arguments in both languages.
        $format = [regex]::Matches($Matches[2], '%[a-zA-Z%]') | ForEach-Object { $_.Value }
        "$($Matches[1])=$($format -join ',')"
    }
}

try {
    Expand-Archive -LiteralPath (Join-Path $root "lancam-obs-windows-x64.zip") -DestinationPath (Join-Path $sandbox "zip")
    if (-not (Test-Path -LiteralPath (Join-Path $sandbox "zip\install.ps1"))) { throw "Missing install.ps1" }
    $installer::Install($sandbox)
    Assert-PluginPayload
    $diff = Compare-Object (Get-LocaleSignature "en-US") (Get-LocaleSignature "es-ES") -CaseSensitive
    if ($diff) { throw "OBS translation keys or format specifiers differ: $($diff.InputObject)" }

    Set-Content -LiteralPath $dll -Value "old DLL"
    Set-Content -LiteralPath $locale -Value "old locale"
    $other = Join-Path $target "unrelated.txt"
    Set-Content -LiteralPath $other -Value "preserve me"
    $lock = [IO.File]::OpenRead($dll)
    try {
        $failed = $false
        try { $installer::Install($sandbox) } catch [IO.IOException] { $failed = $true }
        if (-not $failed) { throw "Updated a locked plugin" }
    } finally { $lock.Dispose() }
    if ((Get-Content -LiteralPath $dll) -ne "old DLL" -or (Get-Content -LiteralPath $locale) -ne "old locale") {
        throw "Failed update did not restore the previous installation"
    }
    $installer::Install($sandbox)
    Assert-PluginPayload
    if ((Get-Content -LiteralPath $other) -ne "preserve me") { throw "Unrelated file changed" }
    if (Get-ChildItem -LiteralPath $target -File -Recurse -Filter "*.bak") { throw "Backup left behind" }
    Write-Host "Passed: clean install, ZIP parity, locked DLL rollback, update and file preservation."
} finally {
    if ((Test-Path -LiteralPath $sandbox) -and (Split-Path -Parent (Resolve-Path -LiteralPath $sandbox).Path) -eq $build) {
        Remove-Item -LiteralPath $sandbox -Recurse -Force
    }
}
