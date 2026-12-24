# Puts back what lessons-backup.ps1 saved, after the database was cleared and the backend has started once (so Flyway
# created the tables and the 25 EN chapters). It replaces the chapter photos, transcripts and chunks with the saved ones
# and copies the photo files back if they are gone. It does not touch quizzes, users or the text of the chapter pages.
#   powershell -ExecutionPolicy Bypass -File tutor\scripts\lessons-restore.ps1
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
$snap = Join-Path $root 'tutor\data\snapshots'
$dump = Join-Path $snap 'tutor-lessons.dump'
if (-not (Test-Path $dump)) { throw "No backup at $dump - run lessons-backup.ps1 first" }

# The photo files first: the rows point at them.
$uploads = Join-Path $root 'backend\uploads\en-chapters'
if (Test-Path (Join-Path $snap 'en-chapters')) {
  robocopy (Join-Path $snap 'en-chapters') $uploads /E /XC /XN /XO /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw 'robocopy failed' }
}

docker cp $dump mathlms-postgres:/tmp/tutor-lessons.dump
if ($LASTEXITCODE -ne 0) { throw 'docker cp failed' }
# V73: the written-out pages and their drawings point at the photos, so they go (and come back) with them.
docker exec mathlms-postgres psql -U mathlms -d mathlms -v ON_ERROR_STOP=1 -c "truncate tutor_chunks, tutor_photo_transcripts, en_photo_lessons, en_photo_drawings, en_chapter_photos"
if ($LASTEXITCODE -ne 0) { throw 'truncate failed' }
docker exec mathlms-postgres pg_restore -U mathlms -d mathlms --data-only --exit-on-error `
  -t en_chapter_photos -t tutor_photo_transcripts -t tutor_chunks -t en_photo_lessons /tmp/tutor-lessons.dump
if ($LASTEXITCODE -ne 0) { throw 'pg_restore failed (the chapters must have the same ids as when the backup was made)' }
# V126: a drawing also keeps the account that approved or rejected it. The accounts are not in this backup, so after a
# database reset that id is nobody's or somebody else's: the drawings go in without that check, their decisions and dates
# stay, and the name is dropped.
docker exec mathlms-postgres pg_restore -U mathlms -d mathlms --data-only --exit-on-error --disable-triggers `
  -t en_photo_drawings /tmp/tutor-lessons.dump
if ($LASTEXITCODE -ne 0) { throw 'pg_restore of the drawings failed' }
docker exec mathlms-postgres psql -U mathlms -d mathlms -v ON_ERROR_STOP=1 -c "update en_photo_drawings set decided_by = null where decided_by is not null"
if ($LASTEXITCODE -ne 0) { throw 'clearing the names on the drawings failed' }
# Identity counters follow the restored ids, so the next upload does not reuse one.
docker exec mathlms-postgres psql -U mathlms -d mathlms -At -c "select setval(pg_get_serial_sequence('en_chapter_photos','id'), (select coalesce(max(id),1) from en_chapter_photos)), setval(pg_get_serial_sequence('tutor_chunks','id'), (select coalesce(max(id),1) from tutor_chunks)), setval(pg_get_serial_sequence('en_photo_drawings','id'), (select coalesce(max(id),1) from en_photo_drawings))" | Out-Null

$counts = docker exec mathlms-postgres psql -U mathlms -d mathlms -At -c "select (select count(*) from en_chapter_photos), (select count(*) from tutor_photo_transcripts), (select count(*) from tutor_chunks), (select count(*) from en_photo_lessons), (select count(*) from en_photo_drawings)"
Write-Host "Restored (photos | transcripts | chunks | written-out pages | drawings): $counts"
Write-Host 'A backup made before V73 has no written-out pages, and in one made before V126 every drawing waits for approval: fill them with  cd tutor; uv run python -X utf8 scripts/publish_lessons.py'
Write-Host 'For "Dă-mi una asemănătoare" run once: cd tutor; uv run python -X utf8 -m tutor.similar_index'
