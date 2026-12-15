# Run with Windows PowerShell -NoProfile. Synthetic unless explicitly selected.
[CmdletBinding(DefaultParameterSetName='Synthetic')]
param(
    [Parameter(ParameterSetName='Archive')][switch]$RestoreBackup,
    [Parameter(ParameterSetName='Synthetic')][switch]$Nutrition,
    [Parameter(ParameterSetName='Fallback')][switch]$NutritionFallback
)
$ErrorActionPreference = 'Stop'
$stage = 'runtime verification'
$ok = $false
$root = $null
$worker = $null
try {
    $cache = Join-Path $env:LOCALAPPDATA 'FitTrack-R3C'
    $tools = Join-Path $HOME 'Downloads\mongodb-database-tools-windows-x86_64-100.20.1\mongodb-database-tools-windows-x86_64-100.20.1\bin'
    $node = Join-Path $cache 'node.exe'
    $mongo = Join-Path $cache 'mongod.exe'
    $restore = Join-Path $tools 'mongorestore.exe'
    $dump = Join-Path $tools 'mongodump.exe'
    function Assert-RuntimeHash($file, $hash) {
        if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $hash) { throw 'runtime' }
    }
    Assert-RuntimeHash $node '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'
    Assert-RuntimeHash $mongo '5DBBE39532F8B6D7B97159B918C283AB0DDB86F09A2C836B10BAB2B01FFF7DA0'
    Assert-RuntimeHash $restore '8F7AF70B5539E6932395375AFFF81482724A94BD532B919645CA0F2104054718'
    if (!$RestoreBackup) {
        Assert-RuntimeHash $dump '895211F71EBD14337C93E3BAA6FFE846A6D9CB48564B86C9AE0249B5A22FBFCA'
    }
    $stage = 'private temporary directory'
    $parent = [IO.Path]::GetTempPath()
    $repo = (Resolve-Path "$PSScriptRoot\..\..\..").Path
    if ($parent -notmatch '^[A-Za-z]:\\' -or $parent.StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) { throw 'location' }
    for ($dir = Get-Item -LiteralPath $parent; $dir; $dir = $dir.Parent) {
        if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'reparse' }
    }
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
    $path = Join-Path $parent ('fittrack-r3c-' + [guid]::NewGuid())
    if (Test-Path -LiteralPath $path) { throw 'collision' }
    $root = [IO.Directory]::CreateDirectory($path, $acl).FullName
    $stage = 'isolated worker'
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = $node
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.EnvironmentVariables.Clear()
    $clean = @{
        SystemRoot=$env:SystemRoot; WINDIR=$env:SystemRoot; PATH="$env:SystemRoot\System32;C:\Program Files\Git\cmd"
        TEMP=$root; TMP=$root; HOME=$root; USERPROFILE=$root; LOCALAPPDATA=$root; APPDATA=$root; USERNAME='rehearsal'
        MONGOMS_SYSTEM_BINARY=$mongo; MONGOMS_VERSION='8.0.40'; MONGOMS_RUNTIME_DOWNLOAD='false'
        MONGOMS_DOWNLOAD_DIR=$root; GIT_CONFIG_NOSYSTEM='1'
    }
    foreach ($key in $clean.Keys) { $start.EnvironmentVariables[$key] = $clean[$key] }
    $start.Arguments = '"{0}\r3c.mjs" "{1}"' -f $PSScriptRoot,$tools
    if ($Nutrition) { $start.Arguments = '"{0}\nutrition-recovery.mjs" "{1}"' -f $PSScriptRoot,$tools }
    if ($NutritionFallback) { $start.Arguments = '"{0}\nutrition-recovery.mjs" "{1}" fallback' -f $PSScriptRoot,$tools }
    if ($RestoreBackup) { $start.Arguments += ' "{0}\FitTrack-Backups"' -f $HOME }
    $worker = [Diagnostics.Process]::Start($start)
    $stderr = $worker.StandardError.ReadToEndAsync()
    while ($null -ne ($line = $worker.StandardOutput.ReadLine())) {
        if ($line -cmatch '^R3C [a-zA-Z0-9 ._-]+$') { Write-Output $line }
    }
    $worker.WaitForExit()
    $ok = $worker.ExitCode -eq 0
} catch {
    Write-Output "R3C failed during $stage"
} finally {
    if ($root) {
        try {
            if ($worker -and !$worker.HasExited) { throw 'running' }
            if ((Get-Item -LiteralPath $root).FullName -ne $path -or [IO.Path]::GetDirectoryName($root) -ne $parent.TrimEnd('\')) { throw 'location' }
            if (Test-Path -LiteralPath (Join-Path $root 'node_modules')) { throw 'junction' }
            if (Get-ChildItem -LiteralPath $root -Recurse -Force -Attributes ReparsePoint) { throw 'link' }
            Remove-Item -LiteralPath $root -Force -Recurse
            if (Test-Path -LiteralPath $root) { throw 'cleanup' }
            Write-Output 'R3C cleanup verified'
        } catch {
            $ok = $false
            Write-Output 'R3C cleanup incomplete. Inspect the temporary fittrack-r3c directory before retrying.'
        }
    }
}
if (!$ok) { exit 1 }
