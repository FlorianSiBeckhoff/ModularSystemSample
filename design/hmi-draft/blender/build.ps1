# Builds the 3D model with Blender (no window) and waits until it is done.
# build\cup-line.glb fits every number of cups (1 to 12): the HMI puts it together for CUPS_PER_ROW.
# -Cups only sets what the preview shows (build\cup-line-preview.glb, .blend, .png).
#   .\build.ps1                    model, preview for 2 cups
#   .\build.ps1 -Cups 12 -Render   preview for 12 cups, with a Cycles picture (cup-line.png)
param([int]$Cups = 2, [switch]$Render, [int]$Samples = 128, [int]$Width = 1920, [int]$Height = 1080)

$out = Join-Path $PSScriptRoot '..\build' | Resolve-Path -ErrorAction SilentlyContinue
if (-not $out) { $out = New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '..\build') }
$out = "$out"
$log = Join-Path $out 'build.log'
Remove-Item $log -ErrorAction SilentlyContinue

# Blender from the Microsoft Store starts through its launcher, which returns at once.
$blender = (Get-Command blender.exe -ErrorAction SilentlyContinue).Source
if (-not $blender) {
    $blender = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WindowsApps\BlenderFoundation.Blender_*\blender-launcher.exe" |
               Select-Object -First 1 -ExpandProperty FullName
}
if (-not $blender) { throw 'Blender not found' }

$bargs = @('-b', '--factory-startup', '--python', (Join-Path $PSScriptRoot 'build_line.py'), '--', $out,
          '--cups', $Cups, '--samples', $Samples, '--res', $Width, $Height)
if ($Render) { $bargs += '--render' }
& $blender @bargs | Out-Null

$t = Get-Date
while ($true) {
    Start-Sleep -Seconds 2
    if (Test-Path $log) {
        $text = Get-Content $log -Raw
        if ($text -match 'DONE' -or $text -match 'Traceback') { break }
    }
    if (((Get-Date) - $t).TotalMinutes -gt 60) { Write-Warning 'timeout'; break }
}
Get-Content $log | Where-Object { $_ -match "^\[|Traceback|Error" }
