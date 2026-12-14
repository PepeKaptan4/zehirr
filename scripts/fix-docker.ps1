Write-Host "Stopping Docker Desktop..."
Stop-Process -Name "Docker Desktop", "com.docker.backend", "com.docker.build" -Force -ErrorAction SilentlyContinue
wsl --shutdown
Start-Sleep -Seconds 4
$run = Join-Path $env:LOCALAPPDATA "Docker\run"
Write-Host "Removing stale sockets in $run"
Get-ChildItem $run -Filter "*.sock*" -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  - $($_.Name)"; Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue }
Write-Host "Starting Docker Desktop..."
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Host "DOCKER_READY"; docker version --format "Server {{.Server.Version}}"; exit 0 }
}
Write-Host "DOCKER_NOT_READY"
