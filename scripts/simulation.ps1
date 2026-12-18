$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$project = 'attract-crm-sim'
$compose = @('-p', $project, '-f', 'compose.simulation.yaml')
if (Test-Path -LiteralPath '.env') { $compose += @('--env-file', '.env') }

function Invoke-SimulationCompose([string[]]$Arguments) {
    & docker compose @compose @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Simulation compose command failed (exit $LASTEXITCODE)" }
}

function Enable-SimulationBonuses {
    $brokerFile = Join-Path (Get-Location) '.env.broker'
    if (!(Test-Path -LiteralPath $brokerFile)) {
        $accounts = @{}
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            foreach ($name in 'ishaan.deka','meera.borah') {
                $bytes = New-Object byte[] 32
                $rng.GetBytes($bytes)
                $accounts["$name.broker@example.com"] = [Convert]::ToBase64String($bytes)
            }
        } finally { $rng.Dispose() }
        $accounts | ConvertTo-Json | Set-Content -LiteralPath $brokerFile -Encoding ascii
    }
    Get-Content -LiteralPath $brokerFile -Raw | & docker compose @compose exec -T api python -m app.broker_demo
    if ($LASTEXITCODE -ne 0) { throw 'Simulation broker provisioning failed' }
    Invoke-SimulationCompose @('exec','-T','api','python','-m','app.whatsapp_demo')
}

switch ($args[0]) {
    'enrich' {
        Invoke-SimulationCompose @('exec','-T','api','python','-m','app.simulation','--enrich')
        Enable-SimulationBonuses
    }
    'start' {
        Invoke-SimulationCompose @('build', 'api', 'web')
        Invoke-SimulationCompose @('up', '-d', 'db')
        Invoke-SimulationCompose @('run', '--rm', 'api', 'alembic', 'upgrade', 'head')
        Invoke-SimulationCompose @('up', '-d', 'api', 'worker', 'web')
        Write-Output 'Simulation workspace ready: http://127.0.0.1:5174'
    }
    'seed' {
        Invoke-SimulationCompose @('run', '--rm', '-T', 'api', 'alembic', 'upgrade', 'head')
        Invoke-SimulationCompose @('run', '--rm', '-T', 'api', 'python', '-m', 'app.seed')
        $staffFile = Join-Path (Get-Location) '.env.staff'
        if (!(Test-Path -LiteralPath $staffFile)) {
            $staff = @{}
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            foreach ($name in 'rajiv.khanna','nandita.sharma','vikram.malhotra','ishita.sen','aditya.bora','meera.kapoor') {
                $bytes = New-Object byte[] 24
                $rng.GetBytes($bytes)
                $staff["$name.staff@example.com"] = [Convert]::ToBase64String($bytes)
            }
            $rng.Dispose()
            [IO.File]::WriteAllText($staffFile, ($staff | ConvertTo-Json))
        }
        Get-Content -LiteralPath $staffFile -Raw | & docker compose @compose run --rm -T api python -m app.credentials
        if ($LASTEXITCODE -ne 0) { throw 'Simulation staff credential provisioning failed' }
        Invoke-SimulationCompose @('run', '--rm', '-T', 'api', 'python', '-m', 'app.simulation')
        Enable-SimulationBonuses
    }
    'stop' { Invoke-SimulationCompose @('down', '--remove-orphans') }
    'reset' {
        Write-Warning 'This deletes only the attract-crm-sim containers and attract-crm-simulation-data volume.'
        Invoke-SimulationCompose @('down', '--volumes', '--remove-orphans')
    }
    'status' { Invoke-SimulationCompose @('ps') }
    default { throw 'Usage: ./scripts/simulation.ps1 start|seed|enrich|status|stop|reset' }
}
