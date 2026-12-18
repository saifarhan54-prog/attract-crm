# Optional feature demo; run only on a checkout containing the broker bonus.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
& (Join-Path $PSScriptRoot 'setup.ps1')
function Compose {
    docker compose -f compose.broker.yaml -p attract-crm-broker-demo @args
    if ($LASTEXITCODE -ne 0) { throw 'Broker demo Compose step failed' }
}
function New-PrivatePassword {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}
if (!(Test-Path -LiteralPath .env.broker)) {
    @{
        'ishaan.deka.broker@example.com' = New-PrivatePassword
        'meera.borah.broker@example.com' = New-PrivatePassword
    } | ConvertTo-Json | Set-Content -LiteralPath .env.broker -Encoding ascii
}
if (!(Test-Path -LiteralPath .env.staff)) {
    $accounts = @{}

    foreach ($name in @('rajiv.khanna','nandita.sharma','vikram.malhotra','ishita.sen','aditya.bora','meera.kapoor')) {
        $accounts[$name + '.staff@example.com'] = New-PrivatePassword
    }
    $accounts | ConvertTo-Json | Set-Content -LiteralPath .env.staff -Encoding ascii
}
Compose up -d --wait db
Compose build api web
Compose run --rm -T api alembic upgrade head
Compose run --rm -T api python -m app.seed
Get-Content -LiteralPath .env.broker -Raw | docker compose -f compose.broker.yaml -p attract-crm-broker-demo run --rm -T api python -m app.broker_demo
if ($LASTEXITCODE -ne 0) { throw 'Broker provisioning failed' }
Get-Content -LiteralPath .env.staff -Raw | docker compose -f compose.broker.yaml -p attract-crm-broker-demo run --rm -T api python -m app.credentials
if ($LASTEXITCODE -ne 0) { throw 'Demo staff provisioning failed' }
Compose up -d api web
Write-Output 'Broker workspace: http://127.0.0.1:15177/broker (fictional data)'
