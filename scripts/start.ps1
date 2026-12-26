# SPDX-License-Identifier: Apache-2.0
# Start zehirr with the profile that fits this machine (Windows). Same rules as scripts/start.sh:
#   gpu     NVIDIA GPU with >= 7.5 GB that Docker can use: compose.gpu.yaml, qwen3.5:9b
#   small   NVIDIA GPU with less memory: compose.gpu.yaml + .env.laptop (qwen3.5:4b on the GPU)
#   laptop  no usable GPU: .env.laptop on CPU
# $env:ZEHIRR_OFFLINE = "1" cuts every container off from the internet (compose.offline.yaml); not for the first start.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\start.ps1 [-DryRun] [-- extra compose up args]
# Your .env is read in every profile (port, plugins, ...). The small and laptop profiles bring their
# own models; to use another one there, set it for this window: $env:VICTIM_MODEL = "..."
# Force a profile with $env:ZEHIRR_PROFILE = "gpu" | "small" | "laptop".
param([switch]$DryRun, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Extra)
# Not "Stop": Windows PowerShell 5.1 would then treat the first line docker or nvidia-smi writes to
# stderr (its progress, a warning) as a fatal error. Exit codes are checked instead.
$ErrorActionPreference = "Continue"
Set-Location (Split-Path -Parent $PSScriptRoot) -ErrorAction Stop

$profileName = $env:ZEHIRR_PROFILE
$reason = "set by ZEHIRR_PROFILE"
if (-not $profileName) {
    $vram = 0
    if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
        $out = & nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>$null
        if ($LASTEXITCODE -eq 0 -and $out) {
            $vram = ($out | ForEach-Object { [int]($_ -replace '[^0-9]', '') } | Measure-Object -Maximum).Maximum
        }
    }
    $dockerGpu = $true
    if ($vram -gt 0 -and -not $DryRun) {
        & docker run --rm --pull=missing --gpus all busybox true *> $null
        $dockerGpu = ($LASTEXITCODE -eq 0)
    }
    if ($vram -gt 0 -and -not $dockerGpu) {
        $profileName = "laptop"; $reason = "an NVIDIA GPU with $vram MiB, but Docker can't use it (update Docker Desktop and the NVIDIA driver)"
    } elseif ($vram -ge 7500) {
        $profileName = "gpu"; $reason = "NVIDIA GPU with $vram MiB"
    } elseif ($vram -gt 0) {
        $profileName = "small"; $reason = "NVIDIA GPU with only $vram MiB"
    } else {
        $profileName = "laptop"; $reason = "no NVIDIA GPU found"
    }
}

# With --env-file, compose no longer reads .env by itself.
$own = @(); if (Test-Path ".env") { $own = @("--env-file", ".env") }
switch ($profileName) {
    "gpu"    { $composeArgs = @("-f", "compose.yaml", "-f", "compose.gpu.yaml") }
    "small"  { $composeArgs = $own + @("--env-file", ".env.laptop", "-f", "compose.yaml", "-f", "compose.gpu.yaml") }
    "laptop" { $composeArgs = $own + @("--env-file", ".env.laptop", "-f", "compose.yaml") }
    default  { [Console]::Error.WriteLine("unknown profile '$profileName' (gpu, small or laptop)"); exit 2 }
}
$service = "core"
if ($env:ZEHIRR_OFFLINE -eq "1") { $composeArgs += @("-f", "compose.offline.yaml"); $reason += ", no way out to the internet"; $service = "door" }
$cmd = @("compose") + $composeArgs + @("up", "-d") + @($Extra | Where-Object { $_ -and $_ -ne "--" })

[Console]::Error.WriteLine("zehirr: profile '$profileName' ($reason)")
if ($DryRun) { Write-Output ("docker " + ($cmd -join " ")); exit 0 }
& docker info *> $null
if ($LASTEXITCODE -ne 0) {
    [Console]::Error.WriteLine("Docker is not running. Start Docker Desktop and try again.")
    exit 1
}
# Going offline or back replaces the network, and compose then reconnects running containers without
# their names. Taking them down first avoids that; volumes (models, matches) are not touched.
$want = if ($env:ZEHIRR_OFFLINE -eq "1") { "true" } else { "false" }
$have = (& docker network ls --filter name=^zehirr_default$ --format '{{.Internal}}') -join ''
if ($have -and $have -ne $want) {
    $downArgs = @("compose") + $composeArgs + @("down", "--remove-orphans")
    & docker @downArgs
}
& docker @cmd
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$portArgs = @("compose") + $composeArgs + @("port", $service, "8080")
$address = & docker @portArgs 2>$null | Select-Object -First 1
if (-not $address) { $address = "127.0.0.1:" + $(if ($env:ZEHIRR_PORT) { $env:ZEHIRR_PORT } else { "8080" }) }
[Console]::Error.WriteLine("zehirr is starting: http://$address (the first start downloads the model)")
