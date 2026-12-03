param(
    [string]$Exe = ".\src-tauri\target\release\recordly-desktop.exe",
    [int]$Samples = 3,
    [int]$IdleSeconds = 10
)

$ErrorActionPreference = "Stop"
$exePath = (Resolve-Path $Exe).Path

Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public class RecordlyWindowFinder {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

  public static IntPtr FindMainWindow(int processId) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      uint pid;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid != (uint)processId || !IsWindowVisible(hWnd)) return true;
      var title = new StringBuilder(256);
      GetWindowText(hWnd, title, title.Capacity);
      if (title.ToString() != "Recordly") return true;
      RECT rect;
      GetWindowRect(hWnd, out rect);
      if (rect.Right - rect.Left < 800 || rect.Bottom - rect.Top < 600) return true;
      found = hWnd;
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
'@

function Get-ProcessTreeMemory([int]$RootId) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, WorkingSetSize, PrivatePageCount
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
    $tree = $all | Where-Object { $ids.Contains([int]$_.ProcessId) }
    [pscustomobject]@{
        WorkingSet = ($tree | Measure-Object WorkingSetSize -Sum).Sum
        Private = ($tree | Measure-Object PrivatePageCount -Sum).Sum
    }
}

$results = @()
for ($i = 1; $i -le $Samples; $i++) {
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    $process = Start-Process -FilePath $exePath -PassThru
    $deadline = (Get-Date).AddSeconds(30)
    $handle = [IntPtr]::Zero
    do {
        Start-Sleep -Milliseconds 25
        $process.Refresh()
        if (-not $process.HasExited) { $handle = [RecordlyWindowFinder]::FindMainWindow($process.Id) }
    } while (-not $process.HasExited -and $handle -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline)
    $stopwatch.Stop()
    $startupMs = $stopwatch.ElapsedMilliseconds
    if ($process.HasExited) {
        throw "Recordly exited before showing a window (sample $i)."
    }
    if ($handle -eq [IntPtr]::Zero) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        throw "Recordly did not show a visible main window (sample $i)."
    }
    Start-Sleep -Seconds $IdleSeconds
    $memory = Get-ProcessTreeMemory -RootId $process.Id
    $results += [pscustomobject]@{
        Sample = $i
        StartupMs = $startupMs
        IdleWorkingSetMB = [math]::Round($memory.WorkingSet / 1MB, 1)
        IdlePrivateMB = [math]::Round($memory.Private / 1MB, 1)
    }
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
}

$results | Format-Table -AutoSize
$avgStartup = [math]::Round(($results | Measure-Object StartupMs -Average).Average, 0)
$avgWorkingSet = [math]::Round(($results | Measure-Object IdleWorkingSetMB -Average).Average, 1)
$avgPrivate = [math]::Round(($results | Measure-Object IdlePrivateMB -Average).Average, 1)
Write-Host ""
Write-Host "Average startup: ${avgStartup} ms"
Write-Host "Average idle working set (process tree): ${avgWorkingSet} MB"
Write-Host "Average idle private memory (process tree): ${avgPrivate} MB"
