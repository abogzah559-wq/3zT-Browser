# where the main process's private memory is: 3zT and Electron with nothing of ours
$e = (Resolve-Path electron-bin\electron.exe).Path; $here = (Get-Location).Path; New-Item -ItemType Directory -Force tests\out | Out-Null
function Show($name, $arguments, $seconds) {
  $env:TZT_PROFILE = "$env:RUNNER_TEMP\map-$name"; "===== $name"
  $p = Start-Process $e -ArgumentList $arguments -PassThru; Start-Sleep $seconds
  $q = Get-Process -Id $p.Id; "private $([math]::Round($q.PrivateMemorySize64/1MB,1)) MB, threads $($q.Threads.Count), handles $($q.HandleCount), modules $($q.Modules.Count)"
  python tests\memory-map.py $p.Id
  $q.Modules | ForEach-Object ModuleName | Sort-Object | Set-Content "tests\out\modules-$name.txt"
  if (Test-Path "$env:TZT_PROFILE\calls.txt") { Get-Content "$env:TZT_PROFILE\calls.txt" }
  $p.CloseMainWindow() | Out-Null; Start-Sleep 4; if (!$p.HasExited) { $p.Kill() }; Start-Sleep 2
}
Show 'blank' "`"$here\tests\lib\blank`"" 25
$env:TARGET = $here
Show 'ours' "`"$here\tests\lib\probe`" `"$here`"" 25
Show 'calls' "`"$here\tests\lib\calls`"" 30
"===== modules that only we load"
Compare-Object (Get-Content tests\out\modules-blank.txt) (Get-Content tests\out\modules-ours.txt) | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" }
