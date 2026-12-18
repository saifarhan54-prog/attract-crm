# Start the core CRM with both bonuses using its existing fictional dataset.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
& (Join-Path $PSScriptRoot 'setup.ps1')

function New-PrivatePassword {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}

function Invoke-CoreCompose([string[]]$Arguments) {
    & docker compose @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Core CRM Compose command failed (exit $LASTEXITCODE)" }
}

if (!(Test-Path -LiteralPath '.env.staff')) {
    $staff = @{}
    foreach ($name in 'rajiv.khanna','nandita.sharma','vikram.malhotra','ishita.sen','aditya.bora','meera.kapoor') {
        $staff["$name.staff@example.com"] = New-PrivatePassword
    }
    $staff | ConvertTo-Json | Set-Content -LiteralPath '.env.staff' -Encoding ascii
}
if (!(Test-Path -LiteralPath '.env.broker')) {
    @{
        'ishaan.deka.broker@example.com' = New-PrivatePassword
        'meera.borah.broker@example.com' = New-PrivatePassword
    } | ConvertTo-Json | Set-Content -LiteralPath '.env.broker' -Encoding ascii
}

Invoke-CoreCompose @('build', 'api', 'web')
Invoke-CoreCompose @('up', '-d', '--wait', 'db')
Invoke-CoreCompose @('run', '--rm', '-T', 'api', 'alembic', 'upgrade', 'head')
$buyers = & docker compose run --rm -T api python -c "from sqlalchemy import func,select; from sqlalchemy.orm import Session; from app.database import engine; from app.models import Lead; s=Session(engine); print(s.scalar(select(func.count()).select_from(Lead))); s.close()"
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the core CRM buyer count' }
if ([int]($buyers | Select-Object -Last 1) -eq 0) {
    Invoke-CoreCompose @('run', '--rm', '-T', 'api', 'python', '-m', 'app.seed', '--demo')
} else {
    Write-Output 'Using the existing core CRM buyers; skipped reseeding.'
}
Invoke-CoreCompose @('run', '--rm', '-T', 'api', 'python', '-m', 'app.whatsapp_demo')
Get-Content -LiteralPath '.env.broker' -Raw | & docker compose run --rm -T api python -m app.broker_demo
if ($LASTEXITCODE -ne 0) { throw 'Broker account provisioning failed' }
Get-Content -LiteralPath '.env.staff' -Raw | & docker compose run --rm -T api python -m app.credentials
if ($LASTEXITCODE -ne 0) { throw 'Staff account provisioning failed' }
Invoke-CoreCompose @('up', '-d', '--wait', 'api', 'worker', 'web')
$port = & docker compose port web 5173
if ($LASTEXITCODE -ne 0) { throw 'Could not determine the web port' }
Write-Output "Staff CRM   http://$port/login"
Write-Output "Simulator   http://$port/whatsapp"
Write-Output "Broker      http://$port/broker"
Write-Output 'Open .env.staff or .env.broker privately for local sign-in details.'
