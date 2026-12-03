param(
    [string]$Exe = ".\src-tauri\target\release\recordly-desktop.exe",
    [int]$Samples = 3,
    [int]$IdleSeconds = 10
)

$ErrorActionPreference = "Stop"
$exePath = Resolve-Path $Exe

function Get-ProcessTreeWorkingSet([int]$RootId) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, WorkingSetSize
    $ids = [System.Collections.Generic.HashSet[int]]::new()
    [void]$ids.Add($RootId)
    $changed = $true
    while ($changed) {
        $changed = $false
        foreach ($process in $all) {
            if ($ids.Contains([int]$process.ParentProcessId) -and -not $ids.Contains([int]$process.ProcessId)) {
                [void]$ids.Add([int]$process.ProcessId)
                $changed = $true
            }
        }
    }
    ($all | Where-Object { $ids.Contains([int]$_.ProcessId) } | Measure-Object WorkingSetSize -Sum).Sum
}

$results = @()
for ($i = 1; $i -le $Samples; $i++) {
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    $process = Start-Process -FilePath $exePath -PassThru
    $deadline = (Get-Date).AddSeconds(30)
    while (-not $process.HasExited -and $process.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 25
        $process.Refresh()
    }
    $stopwatch.Stop()
    $startupMs = $stopwatch.ElapsedMilliseconds
    if ($process.HasExited) {
        throw "Recordly exited before showing a window (sample $i)."
    }
    Start-Sleep -Seconds $IdleSeconds
    $workingSet = Get-ProcessTreeWorkingSet -RootId $process.Id
    $results += [pscustomobject]@{
        Sample = $i
        StartupMs = $startupMs
        IdleWorkingSetMB = [math]::Round($workingSet / 1MB, 1)
    }
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
}

$results | Format-Table -AutoSize
$avgStartup = [math]::Round(($results | Measure-Object StartupMs -Average).Average, 0)
$avgWorkingSet = [math]::Round(($results | Measure-Object IdleWorkingSetMB -Average).Average, 1)
Write-Host ""
Write-Host "Average startup: ${avgStartup} ms"
Write-Host "Average idle working set (process tree): ${avgWorkingSet} MB"
