<#
.SYNOPSIS
  One copy of everything math-lms keeps only on this PC: the local databases, their pictures and tutor/data.

.DESCRIPTION
  Git ignores all of it (the imported EN tests, the redrawn lessons, the scans), so a broken disk would lose it. Makes a
  folder math-lms-pc-<date> in -Destination with:
    <database>.dump     pg_dump -Fc of each local database that exists
    files.zip           tutor/data, backend/uploads, the demo's pictures (.claude/mathlms-demo-uploads) and the guides
                        git ignores (docs/MIGRARE-*.md)
    SHA256SUMS.txt      to check a copy made elsewhere
    RESTORE.txt         how to put it back
  Every dump and the archive are read back before the folder gets its final name: a folder without ".partial" is whole.
  Passwords and keys (.env, secrets/) are NOT in it. It is not encrypted: keep it on a disk or in a cloud of your own.
  Older copies are never deleted.

  powershell -ExecutionPolicy Bypass -File deploy\backup-pc.ps1 -Destination E:\Backup
  powershell -ExecutionPolicy Bypass -File deploy\backup-pc.ps1 -Destination "$env:OneDrive\Backup"
  Exit code 0 = made and checked; 1 = failed.
#>
param(
    [string]$Destination = (Join-Path $env:USERPROFILE 'Backups\math-lms-pc'),
    [string[]]$Databases = @('mathlms_demo', 'mathlms'),
    [string]$Container = 'mathlms-postgres',
    [string]$DbUser = 'mathlms'
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..").Path
$parent = Split-Path $repo -Parent
$repoName = Split-Path $repo -Leaf
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'   # Windows' own: Git's tar cannot write a zip

function Confirm-Ok([string]$what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE)" } }

try {
    $name = 'math-lms-pc-{0:yyyy-MM-dd-HHmm}' -f (Get-Date)
    $final = Join-Path $Destination $name
    $work = "$final.partial"
    if ((Test-Path $final) -or (Test-Path $work)) { throw "$final is already there" }
    New-Item -ItemType Directory -Force -Path $work | Out-Null

    $existing = @(docker exec $Container psql -U $DbUser -d postgres -At -c 'select datname from pg_database')
    Confirm-Ok 'listing the databases (is Docker running?)'
    foreach ($db in $Databases) {
        if ($existing -notcontains $db) { Write-Output "skipped: no database $db here"; continue }
        $inside = "/tmp/backup-pc-$db.dump"
        docker exec $Container pg_dump -U $DbUser -d $db -Fc -f $inside
        Confirm-Ok "pg_dump of $db"
        docker exec $Container pg_restore --file=/dev/null $inside   # reads all of it, writes nothing
        Confirm-Ok "reading back the dump of $db"
        docker cp "${Container}:$inside" (Join-Path $work "$db.dump") | Out-Null
        Confirm-Ok "copying the dump of $db"
        docker exec $Container rm -f $inside
        Write-Output ("{0}.dump: {1:N0} MB" -f $db, ((Get-Item (Join-Path $work "$db.dump")).Length / 1MB))
    }

    $paths = @("$repoName/tutor/data", "$repoName/backend/uploads", '.claude/mathlms-demo-uploads')
    $paths += @(Get-ChildItem (Join-Path $repo 'docs') -Filter 'MIGRARE-*.md' | ForEach-Object { "$repoName/docs/$($_.Name)" })
    $paths = @($paths | Where-Object { Test-Path (Join-Path $parent $_) })
    $zip = Join-Path $work 'files.zip'
    & $tar -a -c -f $zip -C $parent --exclude '__pycache__' $paths
    Confirm-Ok 'packing the files'

    # Opens the archive and compares it, file by file, with what is on the disk.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $packed = @{}
    $archive = [IO.Compression.ZipFile]::OpenRead($zip)
    try { foreach ($e in $archive.Entries) { $packed[$e.FullName.Replace('\', '/')] = $e.Length } } finally { $archive.Dispose() }
    $files = @(); $missing = @()
    foreach ($p in $paths) {
        foreach ($f in @(Get-ChildItem (Join-Path $parent $p) -Recurse -File -Force | Where-Object { $_.FullName -notmatch '\\__pycache__\\' })) {
            $key = $f.FullName.Substring($parent.Length + 1).Replace('\', '/')
            $files += $key
            if (-not $packed.ContainsKey($key) -or $packed[$key] -ne $f.Length) { $missing += $key }
        }
    }
    if ($missing.Count -gt 0) { throw "$($missing.Count) files are missing or cut short in files.zip, e.g. $($missing[0])" }
    & $tar -t -f $zip | Out-Null
    Confirm-Ok 'reading back files.zip'
    Write-Output ("files.zip: {0:N0} MB, {1} files checked" -f ((Get-Item $zip).Length / 1MB), $files.Count)

    @"
Copy of what math-lms kept only on the PC, made $(Get-Date -Format 'yyyy-MM-dd HH:mm').
Commit of the code then: $(git -C $repo rev-parse HEAD)

1. Files: unpack files.zip in the folder that holds "$repoName".
2. A database (in an EMPTY one; the app must be stopped), here mathlms_demo:
     docker compose up -d postgres
     docker exec $Container createdb -U $DbUser mathlms_demo
     docker cp mathlms_demo.dump ${Container}:/tmp/r.dump
     docker exec $Container pg_restore -U $DbUser -d mathlms_demo --no-owner --no-privileges /tmp/r.dump
3. Check a copy: compare Get-FileHash <file> with SHA256SUMS.txt.
Never restore these on the server: they hold the demo accounts, not the real ones.
"@ | Out-File (Join-Path $work 'RESTORE.txt') -Encoding utf8
    $sums = Get-ChildItem $work -File |
        ForEach-Object { "{0}  {1}`n" -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name }
    [IO.File]::WriteAllText((Join-Path $work 'SHA256SUMS.txt'), (-join $sums))   # \n only, so sha256sum -c reads it too

    Rename-Item $work $name
    Write-Output "ok: $final"

    $sameDrive = [IO.Path]::GetPathRoot((Resolve-Path $final).Path) -eq [IO.Path]::GetPathRoot($repo)
    $inOneDrive = $env:OneDrive -and $final.StartsWith($env:OneDrive, [StringComparison]::OrdinalIgnoreCase)
    if ($inOneDrive -and -not (Get-Process OneDrive -ErrorAction SilentlyContinue)) {
        Write-Warning 'OneDrive is not running: the copy is still only on this PC until it starts and finishes syncing.'
    } elseif ($sameDrive -and -not $inOneDrive) {
        Write-Warning 'The copy is on the same disk as the originals: move it to an external disk or to a cloud of your own.'
    }
    exit 0
}
catch {
    Write-Output "FAILED: $($_.Exception.Message)"
    exit 1
}
