# Event Platform: local Windows startup. Works with Windows PowerShell 5.1 and PowerShell 7.
# This script never overwrites an existing .env and never deletes Docker volumes.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Assert-Exit([string]$Message) {
    if ($LASTEXITCODE -ne 0) { throw $Message }
}

function New-Secret {
    $bytes = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) }
    finally { $rng.Dispose() }
    return ([System.BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())
}

try {
    if (-not (Test-Path -LiteralPath 'compose.yaml' -PathType Leaf)) {
        throw 'compose.yaml was not found. Run the script from the cloned project.'
    }
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker is not installed or is not in PATH. Install and start Docker Desktop.'
    }
    $osType = & docker info --format '{{.OSType}}'
    Assert-Exit 'Docker is not running. Start Docker Desktop and wait for the engine.'
    if ($osType -ne 'linux') { throw 'Switch Docker Desktop to Linux containers (WSL 2 backend).' }
    & docker compose version
    Assert-Exit 'Docker Compose v2 is required.'

    $envPath = Join-Path $PSScriptRoot '.env'
    if (-not (Test-Path -LiteralPath $envPath)) {
        $lines = @(
            "MYSQL_PASSWORD=$(New-Secret)"
            "MYSQL_ROOT_PASSWORD=$(New-Secret)"
            "SESSION_SECRET=$(New-Secret)"
            "ADMIN_PASSWORD=$(New-Secret)"
            'PUBLIC_URL=http://localhost:8088'
            'BIND_ADDRESS=127.0.0.1'
            'EXACD_HOST='
            'EXACD_TOKEN='
        )
        # CreateNew protects existing credentials if two startups happen at once.
        $stream = [System.IO.File]::Open($envPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        try {
            $writer = [System.IO.StreamWriter]::new($stream, [System.Text.Encoding]::ASCII)
            try { foreach ($line in $lines) { $writer.WriteLine($line) } }
            finally { $writer.Dispose() }
        }
        finally { $stream.Dispose() }
        Write-Host 'Created a local .env containing confidential credentials. Keep it safe and do not commit it.'
    } else {
        if (-not (Test-Path -LiteralPath $envPath -PathType Leaf)) {
            throw '.env is not a regular file. Check the project directory.'
        }
        Write-Host 'Using the existing .env without changing any secrets.'
    }
    & docker compose config --quiet
    Assert-Exit 'Invalid Compose configuration. Check your .env.'
    & docker compose up -d --build --wait --wait-timeout 300
    Assert-Exit 'Build or startup failed. Inspect docker compose ps and logs.'
    # nginx may retain the upstream IPs of recreated API/web containers.
    & docker compose restart gateway
    Assert-Exit 'Gateway restart failed.'
    & docker compose ps
    Assert-Exit 'Unable to read Compose status.'
    Write-Host ''
    Write-Host 'Default local audience: http://localhost:8088/join/quality-school'
    Write-Host 'Default local admin:    http://localhost:8088/admin'
    Write-Host 'Admin password: read ADMIN_PASSWORD in the local .env privately.'
    Write-Host 'If you changed PUBLIC_URL/BIND_ADDRESS, use your configured address.'
    Write-Host 'Open the pages after the gateway is ready. See README.md.'
} catch {
    Write-Error $_.Exception.Message -ErrorAction Continue
    exit 1
}
