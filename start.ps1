param([switch]$Build)

$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot
$frontendDirectory = Join-Path $projectDirectory 'frontend'
$backendDirectory = Join-Path $projectDirectory 'backend'
$jarPath = Join-Path $backendDirectory 'target\mycomap-0.0.1-SNAPSHOT.jar'

foreach ($command in @('docker', 'npm.cmd')) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw "Brak polecenia $command. Zainstaluj Docker Desktop i Node.js." }
}
if (-not (Test-Path -LiteralPath (Join-Path $projectDirectory '.env'))) {
    throw 'Brak .env. Skopiuj .env.example do .env i ustaw konfiguracje lokalna.'
}
docker info --format '{{.ServerVersion}}' *> $null
if ($LASTEXITCODE -ne 0) { throw 'Uruchom Docker Desktop, poczekaj na gotowosc silnika i ponow .\start.ps1.' }

if ($Build -or -not (Test-Path -LiteralPath $jarPath)) {
    $runningBackend = docker ps -q --filter 'name=^/mycomap-backend$'
    if ($runningBackend) {
        docker stop mycomap-backend
        if ($LASTEXITCODE -ne 0) { throw 'Nie udalo sie zatrzymac backendu przed budowaniem.' }
    }
    docker run --rm --mount "type=bind,source=$backendDirectory,target=/workspace" --mount type=volume,source=mycomap_maven_cache,target=/root/.m2 -w /workspace maven:3.9-eclipse-temurin-21 mvn -q -DskipTests package
    if ($LASTEXITCODE -ne 0) { throw 'Budowanie backendu nie powiodlo sie.' }
}

# Istniejacy backend zostawiamy uruchomiony; -Build przeladowuje aktualny kod.
$backendReady = $false
try {
    $health = Invoke-RestMethod 'http://127.0.0.1:8080/api/health' -TimeoutSec 3
    $backendReady = $health.application -eq 'MycoMap' -and $health.status -eq 'UP'
} catch {}
if (-not $backendReady) { & (Join-Path $projectDirectory 'start-backend.ps1') }

try {
    $frontend = Invoke-WebRequest 'http://127.0.0.1:5173/' -TimeoutSec 3
    if ($frontend.Content -match '<title>MycoMap') {
        Write-Output 'MycoMap dziala: http://127.0.0.1:5173/'
        return
    }
    throw 'Port 5173 jest zajety przez inna aplikacje.'
} catch {
    if ($_.Exception.Message -eq 'Port 5173 jest zajety przez inna aplikacje.') { throw }
}

Push-Location $frontendDirectory
try {
    if (-not (Test-Path -LiteralPath (Join-Path $frontendDirectory 'node_modules'))) {
        npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw 'Instalacja zaleznosci frontendu nie powiodla sie.' }
    }
    Write-Output 'MycoMap: http://127.0.0.1:5173/ . Zostaw to okno otwarte. Ctrl+C zatrzymuje frontend.'
    npm.cmd run dev
    if ($LASTEXITCODE -ne 0) { throw 'Nie udalo sie uruchomic frontendu. Sprawdz, czy port 5173 jest wolny.' }
} finally { Pop-Location }
