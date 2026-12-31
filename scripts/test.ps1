#requires -Version 7.0
<#
.SYNOPSIS
    Runs all simulated checks for UGREEN Studio (no headphones required).
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $root 'apps\desktop'

Push-Location $root
try {
    Write-Host '-- cargo test --workspace --' -ForegroundColor Yellow
    cargo test --workspace

    Write-Host '-- cargo clippy --workspace --all-targets --' -ForegroundColor Yellow
    cargo clippy --workspace --all-targets -- -D warnings
} finally {
    Pop-Location
}

Push-Location $desktop
try {
    if (-not (Test-Path (Join-Path $desktop 'node_modules'))) {
        npm install --no-audit --no-fund
    }
    Write-Host '-- frontend typecheck / lint / build --' -ForegroundColor Yellow
    npm run typecheck
    npm run lint
    npm run build
} finally {
    Pop-Location
}

Write-Host 'All simulated checks passed. Hardware test is separate (see docs/testing.md).' -ForegroundColor Green
