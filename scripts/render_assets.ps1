# SPDX-License-Identifier: Apache-2.0
# Renders the social preview and the LinkedIn cover (PNG) and the LinkedIn carousels (PDF, EN + TR) with headless Chrome or Edge.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\render_assets.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root "docs\assets"
$browser = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw "Chrome or Edge not found" }

function Get-FileUrl([string]$path, [string]$query = "") {
    $uri = ([System.Uri](Resolve-Path $path).Path).AbsoluteUri
    if ($query) { $uri += "?$query" }
    return $uri
}

$common = @("--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--virtual-time-budget=3000")

& $browser @common "--window-size=1280,640" "--screenshot=$assets\social-preview.png" (Get-FileUrl "$assets\social-preview.html") | Out-Null
& $browser @common "--window-size=1584,396" "--screenshot=$assets\linkedin-cover.png" (Get-FileUrl "$assets\linkedin-cover.html") | Out-Null
foreach ($lang in "en", "tr") {
    & $browser @common "--no-pdf-header-footer" "--print-to-pdf=$assets\carousel-$lang.pdf" (Get-FileUrl "$assets\carousel.html" "lang=$lang") | Out-Null
}
Get-ChildItem $assets -Include *.png, *.pdf -Recurse | Select-Object Name, Length
