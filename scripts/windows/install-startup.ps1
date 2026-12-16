# Starts the Course Autopilot plugin server (http://localhost:8080) every time you sign in to Windows,
# hidden, so RemNote keeps the plugin without a terminal. Only needed until the plugin is installed
# from RemNote's plugin store.
#
# Run from the course-autopilot folder, after "npm run build":
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1
# Undo with scripts\windows\uninstall-startup.ps1.

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$server = Join-Path $repo 'scripts\serve-plugin.mjs'
$node = (Get-Command node -ErrorAction Stop).Source
if (-not (Test-Path (Join-Path $repo 'dist\manifest.json'))) {
  Write-Warning 'dist\ is missing. Run "npm run build" first; the server will start anyway.'
}

$startup = [Environment]::GetFolderPath('Startup')
$link = Join-Path $startup 'Course Autopilot plugin.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
# conhost --headless keeps the window hidden; Windows 10 1809+ and Windows 11 have it.
$shortcut.TargetPath = Join-Path $env:WINDIR 'System32\conhost.exe'
$shortcut.Arguments = "--headless `"$node`" `"$server`""
$shortcut.WorkingDirectory = $repo
$shortcut.WindowStyle = 7
$shortcut.Description = 'Serves the Course Autopilot RemNote plugin on http://localhost:8080'
$shortcut.Save()
Write-Host "Added to Startup: $link"

# Start it now too, unless something already answers on 8080.
$busy = Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
if ($busy) {
  Write-Host 'Port 8080 is already in use, so not starting a second copy now.'
} else {
  Start-Process -FilePath $shortcut.TargetPath -ArgumentList $shortcut.Arguments -WorkingDirectory $repo -WindowStyle Hidden
  Write-Host 'Started. In RemNote: Settings > Plugins > Build > Develop from localhost > http://localhost:8080'
}
