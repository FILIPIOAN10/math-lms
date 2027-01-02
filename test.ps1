<#
.SYNOPSIS
  Starts everything the tests need, runs them, then stops what it started.

.DESCRIPTION
  The browser tests run on their own database (mathlms_test, made again at every run), their own Redis database (1) and
  their own upload folder, with a make-believe AI and a make-believe inbox. The dev data is never touched, no email
  leaves this computer and nothing costs money.

.EXAMPLE
  .\test.ps1                               # everything: backend, frontend, tutor, then the browser tests
  .\test.ps1 -Fast                         # without the browser tests
  .\test.ps1 -Browser                      # only the browser tests
  .\test.ps1 LoginE2eTest,QuizFlowE2eTest  # only these browser tests
  .\test.ps1 -Manual                       # no tests: starts the app to be tried by hand, until Enter
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][string[]]$Test,
    [switch]$Fast,
    [switch]$Browser,
    [switch]$Manual
)

# Not 'Stop': in Windows PowerShell that turns every line docker or Maven writes to stderr into a failure.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$Root = $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'
$Tutor = Join-Path $Root 'tutor'
$Logs = Join-Path $Backend 'target\test-logs'
$Database = 'mathlms_test'   # dropped at every run: never the name of a database with real data
$Containers = 'mathlms-postgres', 'mathlms-redis', 'mathlms-mailpit'

$script:servers = @()
$script:startedContainers = @()
$script:dockerWasDown = $false
$script:results = @()

function Say($text) { Write-Host "`n== $text" -ForegroundColor Cyan }

function Quit($text) { throw [System.OperationCanceledException]::new($text) }

function Invoke-Logged($folder, $command, $log) {
    Push-Location $folder
    try { cmd /c "$command > `"$log`" 2>&1" } finally { Pop-Location }
    return $LASTEXITCODE
}

function Wait-Until($seconds, [scriptblock]$ready, $what, $log, $process) {
    $end = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $end) {
        if (& $ready) { return }
        if ($process -and $process.HasExited) { break }
        Start-Sleep -Seconds 2
    }
    if ($log -and (Test-Path $log)) { Get-Content $log -Tail 15 | Write-Host }
    Quit "$what nu a pornit.$(if ($log) { " Detalii: $log" })"
}

function Test-Url($url) {
    try { (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { $false }
}

# With a time limit: when Docker Desktop failed to start, `docker info` never answers.
function Test-Docker {
    $ask = Start-Process docker 'info' -WindowStyle Hidden -PassThru
    $null = $ask.Handle   # without it Windows PowerShell loses the exit code
    if ($ask.WaitForExit(8000)) { return $ask.ExitCode -eq 0 }
    $ask.Kill()
    return $false
}

function Start-Docker {
    if (Test-Docker) { return }
    Say 'Pornesc Docker Desktop (poate dura 1-2 minute)'
    $app = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path $app)) { Quit 'Nu găsesc Docker Desktop. Pornește-l tu și rulează din nou.' }
    $script:dockerWasDown = $true
    $started = Get-Date
    Start-Process $app
    $repaired = $false
    while (-not (Test-Docker)) {
        $failure = Get-Item (Join-Path $env:LOCALAPPDATA 'Docker\backend.error.json') -ErrorAction SilentlyContinue
        if (-not $repaired -and $failure.LastWriteTime -gt $started -and (Get-Content $failure.FullName -Raw) -match 'Docker\W+run\W') {
            # After a sudden stop, socket files stay behind that Docker cannot remove, and it refuses to start. They hold
            # no data; their folder is set aside, not deleted, and Docker makes it again.
            Write-Host 'Docker a rămas blocat după o oprire bruscă. Îl repar și îl pornesc din nou.'
            $repaired = $true
            Get-Process 'Docker Desktop', 'com.docker.backend' -ErrorAction SilentlyContinue | Stop-Process -Force
            Start-Sleep -Seconds 2
            Rename-Item (Join-Path $env:LOCALAPPDATA 'Docker\run') "run-vechi-$(Get-Date -Format 'yyyy-MM-dd-HHmmss')"
            Start-Process $app
        } elseif (((Get-Date) - $started).TotalSeconds -gt 240) {
            Quit 'Docker Desktop nu a pornit. Deschide-l tu. NU apăsa "Reset to factory defaults": șterge toate bazele de date.'
        }
        Start-Sleep -Seconds 2
    }
}

function Start-Containers {
    Say 'Pornesc baza de date, Redis și inboxul de test'
    # Docker brings its old containers up by itself when it starts: those count as started here.
    $running = if ($script:dockerWasDown) { @() } else { @(docker ps --format '{{.Names}}') }
    $script:startedContainers = @($Containers | Where-Object { $running -notcontains $_ })
    $log = Join-Path $Logs 'docker.log'
    if ((Invoke-Logged $Root 'docker compose --profile e2e up -d --wait postgres redis mailpit' $log) -ne 0) {
        Get-Content $log -Tail 15 | Write-Host
        Quit "Containerele nu au pornit. Detalii: $log"
    }
}

# Another backend on 8080 could be on the dev database, with the real AI: the tests must never run against it.
function Assert-PortsFree {
    foreach ($port in 8080, 5173) {
        $busy = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($busy) {
            $name = (Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue).ProcessName
            Quit "Portul $port e deja folosit de $name (PID $($busy.OwningProcess)). Oprește serverul pornit acolo (Ctrl+C în fereastra lui) și rulează din nou."
        }
    }
}

function Start-Server($folder, $command, $log, $variables) {
    $before = @{}
    foreach ($name in $variables.Keys) {
        $before[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $variables[$name])
    }
    try {
        $process = Start-Process cmd.exe -ArgumentList "/c `"$command > `"$log`" 2>&1`"" -WorkingDirectory $folder `
            -WindowStyle Hidden -PassThru
    } finally {
        # Put back, so the backend's own tests never see them.
        foreach ($name in $variables.Keys) { [Environment]::SetEnvironmentVariable($name, $before[$name]) }
    }
    $script:servers += $process
    return $process
}

function Start-App {
    Assert-PortsFree
    Say "Fac o bază de date goală ($Database)"
    $log = Join-Path $Logs 'database.log'
    $made = Invoke-Logged $Root "docker exec mathlms-postgres dropdb -U mathlms --if-exists $Database && docker exec mathlms-postgres createdb -U mathlms $Database && docker exec mathlms-redis redis-cli -n 1 flushdb" $log
    if ($made -ne 0) { Get-Content $log | Write-Host; Quit "Nu am putut face baza $Database." }

    Say 'Pornesc serverul și pagina web'
    $uploads = Join-Path $Backend 'target\test-uploads'
    $backendLog = Join-Path $Logs 'backend.log'
    # These win over backend\.env.
    $server = Start-Server $Backend '.\mvnw.cmd spring-boot:run' $backendLog @{
        SPRING_DATASOURCE_URL         = "jdbc:postgresql://localhost:5433/$Database"
        SPRING_DATA_REDIS_DATABASE    = '1'
        SMTP_HOST                     = 'localhost'
        SMTP_PORT                     = '1025'
        SMTP_USER                     = 'e2e@mathlms.test'
        SMTP_PASS                     = 'e2e'
        AI_IMPORT_ENABLED             = 'true'
        AI_PROVIDER                   = 'fake'
        AI_GRADING_ENABLED            = 'true'
        AI_GRADING_PROVIDER           = 'fake'
        # A make-believe Gemini, which StudentTutorE2eTest runs on this port (FakeGemini); down the rest of the time.
        TUTOR_ENABLED                 = 'true'
        TUTOR_STUDENT_ENABLED         = 'true'
        TUTOR_STUDENT_DAILY_LIMIT     = '20'
        GEMINI_BASE_URL               = 'http://localhost:54331'
        GEMINI_PROJECT                = 'e2e'
        TUTOR_DB_PASSWORD             = ''
        NOTIFY_RESULT_READY           = 'true'
        RATE_LIMIT_ENABLED            = 'false'
        TWO_FACTOR_REQUIRED_FOR_ADMIN = 'false'
        COOKIE_SECURE                 = 'false'
        FRONTEND_BASE_URL             = 'http://localhost:5173'
        PRIVACY_OPERATOR              = 'Test E2E'
        PRIVACY_CONTACT               = 'e2e@mathlms.test'
        FILE_STORAGE_PROVIDER         = 'local'
        QUIZ_PHOTOS_DIR               = "$uploads\quiz-photos"
        QUESTION_IMAGES_DIR           = "$uploads\question-images"
        EN_CHAPTER_IMAGES_DIR         = "$uploads\en-chapters"
        MESSAGE_IMAGES_DIR            = "$uploads\messages"
        AI_PAGES_DIR                  = "$uploads\ai-pages"
    }
    $pageLog = Join-Path $Logs 'frontend.log'
    $page = Start-Server $Frontend 'npm run dev' $pageLog @{}
    Wait-Until 240 { Test-Url 'http://localhost:8080/actuator/health' } 'Serverul' $backendLog $server
    Wait-Until 60 { Test-Url 'http://localhost:5173/login' } 'Pagina web' $pageLog $page

    # Also the proof that this backend is on the test database: the seed fails when Flyway made no tables there.
    $log = Join-Path $Logs 'seed.log'
    $seeded = Invoke-Logged $Root "docker exec -i mathlms-postgres psql -v ON_ERROR_STOP=1 -U mathlms -d $Database < deploy\e2e-seed.sql" $log
    if ($seeded -ne 0) { Get-Content $log | Write-Host; Quit 'Conturile de test nu s-au putut adăuga.' }
}

function Add-Result($name, $ok, $details, $started) {
    $script:results += [pscustomobject]@{
        Ok = $ok; Name = $name; Details = $details; Time = ((Get-Date) - $started).ToString('mm\:ss')
    }
    $mark = if ($ok) { 'OK   ' } else { 'PICAT' }
    Write-Host "$mark $name  $details" -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}

function Invoke-Suite($name, $folder, $command, $logName) {
    Say $name
    $started = Get-Date
    $log = Join-Path $Logs $logName
    $code = Invoke-Logged $folder $command $log
    $ok = $code -eq 0
    if (-not $ok) { Get-Content $log -Tail 25 | Write-Host }
    Add-Result $name $ok $(if ($ok) { '' } else { "detalii: $log" }) $started
}

function Invoke-BrowserTests($names) {
    $what = if ($names) { $names -join ',' } else { '*E2eTest' }
    Say "Testele din browser: $what$(if (-not $names) { ' (cam 30 de minute)' })"
    $started = Get-Date
    $log = Join-Path $Logs 'browser.log'
    $command = ".\mvnw.cmd test -Dgroups=e2e -DexcludedGroups= `"-Dtest=$what`" -Djacoco.skip=true -De2e.aiImport=true " +
        "-De2e.aiGrading=true -De2e.tutor=true -De2e.dbUrl=jdbc:postgresql://localhost:5433/$Database"
    $env:E2E_DB_PASSWORD = 'mathlms_dev_password'
    Push-Location $Backend
    try {
        cmd /c "$command 2>&1" | ForEach-Object {
            Add-Content -Path $log -Value $_ -Encoding UTF8
            if ($_ -match 'Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+), Time elapsed: (\S+) s.* in \S*\.(\w+)$') {
                $bad = [int]$Matches[2] + [int]$Matches[3]
                $state = if ($bad) { 'PICAT' } elseif ($Matches[4] -eq $Matches[1]) { 'SĂRIT' } else { 'OK   ' }
                $color = @{ 'PICAT' = 'Red'; 'SĂRIT' = 'Yellow'; 'OK   ' = 'Green' }[$state]
                Write-Host "  $state $($Matches[6]) ($($Matches[1]) teste, $($Matches[5]) s)" -ForegroundColor $color
            }
        }
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
        Remove-Item Env:E2E_DB_PASSWORD
    }

    $run = 0; $skipped = 0; $failed = @()
    Get-ChildItem (Join-Path $Backend 'target\surefire-reports\TEST-*.xml') -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -ge $started } | ForEach-Object {
            $file = [xml](Get-Content $_.FullName -Raw -Encoding UTF8)
            foreach ($case in $file.SelectNodes('//testcase')) {
                $run++
                if ($case.SelectSingleNode('skipped')) { $skipped++ }
                if ($case.SelectSingleNode('failure|error')) { $failed += "$(($case.classname -split '\.')[-1]).$($case.name)" }
            }
        }
    $details = "$($run - $skipped - $failed.Count) trecute, $($failed.Count) picate, $skipped sărite"
    $ok = $code -eq 0 -and $run -gt $skipped
    if ($code -ne 0 -and -not $failed) { Get-Content $log -Tail 25 | Write-Host }
    Add-Result 'Browser' $ok $details $started
    foreach ($name in $failed) { Write-Host "  PICAT $name" -ForegroundColor Red }
    if ($failed) { Write-Host "  Pozele paginilor: $Backend\target\surefire-reports\screenshots" }
    if ($skipped) { Write-Host '  Sărite aici, rulează doar pe GitHub: Google, aplicația instalată, server oprit, rezumatul săptămânal.' }
    if (-not $ok) { Write-Host "  Tot ce au scris testele: $log" }
}

function Stop-Everything {
    if ($script:servers -or $script:startedContainers) { Say 'Opresc ce am pornit' }
    foreach ($process in $script:servers) {
        if (-not $process.HasExited) { cmd /c "taskkill /PID $($process.Id) /T /F >nul 2>&1" }
    }
    if ($script:startedContainers) { cmd /c "docker stop $($script:startedContainers -join ' ') >nul 2>&1" }
}

$exit = 0
$only = [System.Threading.Mutex]::new($false, 'math-lms-test-ps1')
$mine = $false
try {
    # Two runs at once would drop each other's database.
    try { $mine = $only.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $mine = $true }
    if (-not $mine) { Quit 'Scriptul rulează deja în altă fereastră.' }
    if (@($Fast, $Browser, $Manual, [bool]$Test | Where-Object { $_ }).Count -gt 1) {
        Quit 'Alege o singură variantă: -Fast, -Browser, -Manual sau numele testelor.'
    }
    foreach ($name in $Test) {
        if (-not (Test-Path (Join-Path $Backend "src\test\java\ro\mathlms\e2e\$name.java"))) {
            Quit "Nu există testul din browser '$name'. Numele lor sunt în backend\src\test\java\ro\mathlms\e2e."
        }
    }
    $withApp = -not $Fast
    if ($withApp) { Assert-PortsFree }   # now, not after the twenty minutes of the other tests
    New-Item -ItemType Directory -Force $Logs | Out-Null
    Remove-Item (Join-Path $Logs '*.log') -ErrorAction SilentlyContinue

    Start-Docker
    Start-Containers

    if (-not ($Browser -or $Manual -or $Test)) {
        Invoke-Suite 'Backend (cam 15 minute)' $Backend '.\mvnw.cmd test' 'backend-tests.log'
        Invoke-Suite 'Frontend: teste' $Frontend 'npm test' 'frontend-tests.log'
        Invoke-Suite 'Frontend: build' $Frontend 'npm run build' 'frontend-build.log'
        Invoke-Suite 'Tutor' $Tutor 'uv run pytest -q' 'tutor-tests.log'
    }
    if ($withApp) {
        Start-App
        if ($Manual) {
            Say 'Aplicația e pornită'
            Write-Host 'Aplicația:  http://localhost:5173'
            Write-Host 'Emailurile: http://localhost:8025'
            Write-Host 'Conturi (parola Admin123!): admin@mathlms.local, profesor@mathlms.local, student.activ@mathlms.local, parinte@mathlms.local'
            Read-Host "`nApasă Enter când ai terminat, ca să opresc tot" | Out-Null
        } else {
            Invoke-BrowserTests $Test
        }
    }

    if ($script:results) {
        Say 'Rezultat'
        foreach ($r in $script:results) {
            $mark = if ($r.Ok) { 'OK   ' } else { 'PICAT' }
            Write-Host "$mark $($r.Time)  $($r.Name)  $($r.Details)" -ForegroundColor $(if ($r.Ok) { 'Green' } else { 'Red' })
        }
        if ($script:results | Where-Object { -not $_.Ok }) { $exit = 1 }
    }
} catch [System.OperationCanceledException] {
    Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
    $exit = 2
} finally {
    Stop-Everything
    if ($mine) { $only.ReleaseMutex() }
}
exit $exit
