# Optional feature demo; uses its own database and local-only ports.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function New-PrivatePassword {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}
if (!(Test-Path -LiteralPath .env.whatsapp-demo)) {
    "WHATSAPP_DEMO_POSTGRES_PASSWORD=$(New-PrivatePassword)" | Set-Content -LiteralPath .env.whatsapp-demo -Encoding ascii
}
function Compose {
    docker compose --env-file .env.whatsapp-demo -f compose.whatsapp.yaml -p attract-crm-whatsapp-demo @args
    if ($LASTEXITCODE -ne 0) { throw 'WhatsApp demo Compose step failed' }
}
if (!(Test-Path -LiteralPath .env.whatsapp-demo.staff)) {
    $accounts = @{}

    foreach ($name in @('rajiv.khanna','nandita.sharma','vikram.malhotra','ishita.sen','aditya.bora','meera.kapoor')) {
        $accounts[$name + '.staff@example.com'] = New-PrivatePassword
    }
    $accounts | ConvertTo-Json | Set-Content -LiteralPath .env.whatsapp-demo.staff -Encoding ascii
}
Compose up -d --wait db
Compose build api web
Compose run --rm -T api alembic upgrade head
Compose run --rm -T api python -m app.seed --demo
Compose run --rm -T api python -m app.whatsapp_demo
if ($LASTEXITCODE -ne 0) { throw 'WhatsApp availability setup failed' }
Get-Content -LiteralPath .env.whatsapp-demo.staff -Raw | docker compose --env-file .env.whatsapp-demo -f compose.whatsapp.yaml -p attract-crm-whatsapp-demo run --rm -T api python -m app.credentials
if ($LASTEXITCODE -ne 0) { throw 'Demo staff provisioning failed' }
Compose up -d api web
Write-Output 'WhatsApp simulator: http://127.0.0.1:15178/whatsapp (fictional data; live WhatsApp is disabled)'
