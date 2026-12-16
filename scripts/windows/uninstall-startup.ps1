# Removes the startup item added by install-startup.ps1 and stops the running plugin server.
#   powershell -ExecutionPolicy Bypass -File scripts\windows\uninstall-startup.ps1

$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Course Autopilot plugin.lnk'
if (Test-Path $link) {
  Remove-Item $link
  Write-Host "Removed $link"
} else {
  Write-Host 'No startup item found.'
}

$procs = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like '*serve-plugin.mjs*' }
foreach ($p in $procs) {
  Stop-Process -Id $p.ProcessId -Force
  Write-Host "Stopped the plugin server (process $($p.ProcessId))."
}
