@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Unregister-ScheduledTask -TaskName 'CbiseoSoomgoExtensionUpdate' -Confirm:$false -ErrorAction SilentlyContinue"
reg delete "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.cbiseo.soomgo_updater" /f >nul 2>&1
echo Auto update stopped. Remove the extension in chrome://extensions, then delete %LOCALAPPDATA%\Cbiseo\SoomgoExtension
pause
