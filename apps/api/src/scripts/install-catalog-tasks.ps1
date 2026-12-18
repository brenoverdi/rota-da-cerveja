# Windows PowerShell, logged-in user. Run from this checkout only.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\..\..')).Path
$node = (Get-Command node.exe).Source
$stockName = 'Rota-Catalogo-Meia-Noite'
$ratingsName = 'Rota-Notas-Untappd'
$stock = Get-ScheduledTask -TaskName $stockName -TaskPath '\' -ErrorAction SilentlyContinue
$ratings = Get-ScheduledTask -TaskName $ratingsName -TaskPath '\' -ErrorAction SilentlyContinue
foreach ($task in @($stock, $ratings)) {
  if ($task -and ($task.State -eq 'Running' -or $task.Actions.Count -ne 1 -or $task.Actions[0].WorkingDirectory -ne $root)) {
    throw "Existing task in use or from another checkout: $($task.TaskName)"
  }
}
foreach ($file in @('apps\api\src\scripts\run-catalog-task.cjs','apps\api\node_modules\tsx\dist\cli.mjs','apps\api\src\scripts\refresh-catalog.ts','apps\web\dev\catalog-discover-untappd.mjs','apps\web\dev\catalog-untappd.local.json')) {
  if (!(Test-Path -LiteralPath (Join-Path $root $file))) { throw "Missing $file" }
}

function New-RotaAction([string]$Mode) {
  $runner = Join-Path $root 'apps\api\src\scripts\run-catalog-task.cjs'
  New-ScheduledTaskAction -Execute $node -WorkingDirectory $root -Argument ('"' + $runner + '" ' + $Mode)
}
$stockAction = New-RotaAction 'stock'
$ratingsAction = New-RotaAction 'ratings'
# Use a UTC boundary so European DST does not move the Brazilian midnight job.
$start = [DateTime]::UtcNow.Date.AddHours(3)
if ($start -le [DateTime]::UtcNow) { $start = $start.AddDays(1) }
$daily = New-ScheduledTaskTrigger -Daily -At $start.ToLocalTime()
$daily.StartBoundary = $start.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
$identity = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
function Set-RotaSchedule($Name, $Action, $Trigger, $Minutes) {
  $settings = New-ScheduledTaskSettingsSet -Priority 5 -Hidden -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes $Minutes) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskPath '\' -TaskName $Name -Action $Action -Trigger $Trigger -Settings $settings -Principal $identity -Force | Out-Null
}
Set-RotaSchedule $ratingsName $ratingsAction $hourly 59
Set-RotaSchedule $stockName $stockAction $daily 240
foreach ($name in @($stockName,$ratingsName)) {
  $registered = Get-ScheduledTask -TaskPath '\' -TaskName $name
  $info = $registered | Get-ScheduledTaskInfo
  [pscustomobject]@{Name=$name; State=$registered.State; Start=$registered.Triggers[0].StartBoundary; Interval=$registered.Triggers[0].Repetition.Interval; Next=$info.NextRunTime; Instances=$registered.Settings.MultipleInstances}
}
