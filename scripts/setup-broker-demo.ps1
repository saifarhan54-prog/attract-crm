# Compatibility entry point for the combined core CRM setup.
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'setup-bonuses.ps1')
