#requires -Version 7.0
<#
.SYNOPSIS
    Builds UGREEN Studio release binaries and Windows installers (NSIS + MSI).

.DESCRIPTION
    Runs the frontend build through the Tauri CLI and places artifacts under
    target/release/bundle. Requires Rust (MSVC), Node.js 20+, and the Visual
    Studio C++ build tools.
#>
[CmdletBinding()]
param(
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $root 'apps\desktop'

Write-Host '== UGREEN Studio: Windows release build ==' -ForegroundColor Cyan
Write-Host "Workspace: $root"

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw 'cargo was not found. Install Rust from https://rustup.rs and reopen the terminal.'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'npm was not found. Install Node.js 20 LTS or newer.'
}

if (-not $SkipTests) {
    Write-Host "`n-- cargo test --workspace --" -ForegroundColor Yellow
    Push-Location $root
    try { cargo test --workspace } finally { Pop-Location }
}

Write-Host "`n-- frontend dependencies --" -ForegroundColor Yellow
Push-Location $desktop
try {
    if (-not (Test-Path (Join-Path $desktop 'node_modules'))) {
        npm install --no-audit --no-fund
    }
    npm run typecheck
    npm run tauri build
} finally {
    Pop-Location
}

Write-Host "`nArtifacts:" -ForegroundColor Green
$candidates = @(
    (Join-Path $root 'target\release\ugreen-studio.exe'),
    (Join-Path $root 'target\release\bundle\nsis'),
    (Join-Path $root 'target\release\bundle\msi')
)
foreach ($path in $candidates) {
    if (Test-Path $path) {
        Get-ChildItem $path | Select-Object FullName, Length
    } else {
        Write-Host "  not produced: $path"
    }
}
