$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!(Test-Path .env)) {
    $bytes = New-Object byte[] 32
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    $random.GetBytes($bytes)
    $random.Dispose()
    $secret = [Convert]::ToBase64String($bytes)
    (Get-Content .env.example) -replace '^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$secret" | Set-Content .env -Encoding ascii
}

if (!(Select-String -LiteralPath .env -Pattern '^LOCAL_HOOK_SECRET=.+')) {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    Add-Content -LiteralPath .env -Encoding ascii -Value ("`nLOCAL_HOOK_SECRET=" + [Convert]::ToBase64String($bytes))
}
