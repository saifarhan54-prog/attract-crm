$ErrorActionPreference = 'Stop'
$path = Join-Path $PSScriptRoot '../.env.staff'
if (!(Test-Path -LiteralPath $path)) {
    $staff = @{}
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    foreach ($name in 'rajiv.khanna','nandita.sharma','vikram.malhotra','ishita.sen','aditya.bora','meera.kapoor') {
        $bytes = New-Object byte[] 24
        $rng.GetBytes($bytes)
        $staff["$name.staff@example.com"] = [Convert]::ToBase64String($bytes)
    }
    $rng.Dispose()
    [IO.File]::WriteAllText($path, ($staff | ConvertTo-Json))
}
Get-Content -LiteralPath $path -Raw | docker compose run --rm -T api python -m app.credentials
if ($LASTEXITCODE) { throw 'Staff provisioning failed' }
Write-Output 'Staff credentials ready in .env.staff. Keep this file private.'
