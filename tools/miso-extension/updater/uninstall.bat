@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Unregister-ScheduledTask -TaskName 'CbiseoMisoExtensionUpdate' -Confirm:$false -ErrorAction SilentlyContinue"
echo Auto update stopped. Remove the extension in chrome://extensions, then delete %LOCALAPPDATA%\Cbiseo\MisoExtension
pause
