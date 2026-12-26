@echo off
rem SPDX-License-Identifier: Apache-2.0
rem The zehirr command (scripts/zehirr.py). `start` also works without Python.
setlocal
for %%P in ("py -3" "python") do (
  %%~P -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>nul
  if not errorlevel 1 (
    %%~P "%~dp0scripts\zehirr.py" %*
    goto :done
  )
)
if /i "%~1"=="start" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1"
  goto :done
)
echo zehirr needs Python 3.9 or newer for everything but "start". 1>&2
exit /b 1
:done
exit /b %errorlevel%
