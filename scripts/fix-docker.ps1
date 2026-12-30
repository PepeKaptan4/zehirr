# SPDX-License-Identifier: Apache-2.0
# Restart a Docker Desktop that hangs or stumbles over files of its last run (Windows).
#   -SocketsOnly   leave WSL alone: enough for leftover socket files, and other WSL distributions keep running
param([switch]$SocketsOnly)
Write-Host "Stopping Docker Desktop..."
Stop-Process -Name "Docker Desktop", "com.docker.backend", "com.docker.build" -Force -ErrorAction SilentlyContinue
if (-not $SocketsOnly) { wsl --shutdown }
Start-Sleep -Seconds 4
# A crashed Docker leaves socket files behind that Windows can neither open nor delete ("The file cannot be
# accessed by the system"). They hold no data. Delete what can be deleted; otherwise rename the folder, and
# Docker makes a new one. Images, volumes and settings live elsewhere and are not touched.
foreach ($dir in (Join-Path $env:LOCALAPPDATA "Docker\run"), (Join-Path $env:LOCALAPPDATA "docker-secrets-engine")) {
    if (-not (Test-Path $dir)) { continue }
    Write-Host "Removing stale sockets in $dir"
    $stuck = 0
    foreach ($f in [IO.Directory]::GetFiles($dir)) {
        try { [IO.File]::Delete($f); Write-Host "  - $(Split-Path $f -Leaf)" } catch { $stuck++ }
    }
    if ($stuck) {
        $aside = "$(Split-Path $dir -Leaf).stale-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        Write-Host "  $stuck could not be deleted; the folder is now called $aside"
        Rename-Item $dir $aside
    }
}
Write-Host "Starting Docker Desktop..."
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Host "DOCKER_READY"; docker version --format "Server {{.Server.Version}}"; exit 0 }
}
Write-Host "DOCKER_NOT_READY"
exit 1
