@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Unregister-ScheduledTask -TaskName 'CbiseoMisoExtensionUpdate' -Confirm:$false -ErrorAction SilentlyContinue"
reg delete "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.cbiseo.miso_updater" /f >nul 2>&1
echo Auto update stopped. Remove the extension in chrome://extensions, then delete %LOCALAPPDATA%\Cbiseo\MisoExtension
pause
