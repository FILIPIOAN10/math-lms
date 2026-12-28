-- Clears every TEST from the DEV database (never run it on production) and keeps the accounts, so tests can be made
-- again from scratch. Unlike dev-reset.sql it deletes NO account and changes no password.
--
-- Deletes: quizzes with their questions, variants, hints, requirements a)/b), every attempt and answer (with the
-- points per requirement and the photo pages' rows), daily-review answers, homework, live lessons, paper prints, AI imports
-- (from textbook photos), what came out of them (mistakes notebook, daily problems, badges, notifications, reports, weekly
-- digests), queued emails and the teachers' journal. Ids restart at 1.
-- Keeps: every account and its parent link, classes and who is enrolled, books/chapters/exercises, invite links,
-- the teachers' saved grading comments, messages, the EN chapters with their lessons, the culegere.
--
-- Also clear classes and the content bank (books, chapters, exercises), keeping only the accounts: add  -v clase=1
--
-- Run (from math-lms/):
--   PowerShell: Get-Content -Raw deploy\dev-clear-tests.sql | docker exec -i mathlms-postgres psql -U mathlms -d mathlms
--   with classes: Get-Content -Raw deploy\dev-clear-tests.sql | docker exec -i mathlms-postgres psql -U mathlms -d mathlms -v clase=1
-- Dry run (shows the result, changes nothing): replace the final COMMIT with ROLLBACK.
-- One transaction: any error rolls everything back. The photo files stay in backend/uploads/ (orphans, harmless).

\set ON_ERROR_STOP on
BEGIN;

-- DELETE, not TRUNCATE: TRUNCATE refuses a table that another one references, so its list broke at every new table.
-- DELETE follows each foreign key's own rule (rows go along, or only lose the link); only what has none is listed first.
DELETE FROM item_responses;
DELETE FROM quiz_attempts;
DELETE FROM review_answers;
DELETE FROM quiz_item_hints;
DELETE FROM quiz_options;
DELETE FROM quiz_items;
DELETE FROM quizzes;
DELETE FROM assignments;
DELETE FROM differentiated_homework;
DELETE FROM ai_imports;
DELETE FROM ai_barem_reads;
-- What the app worked out from those tests, or that links to them (the ids start again at 1: an old link would open
-- another test)
DELETE FROM daily_problems;
DELETE FROM notifications;
DELETE FROM student_badges;
DELETE FROM weekly_digests;
DELETE FROM progress_reports;
DELETE FROM en_prediction_snapshots;
DELETE FROM idempotency_keys;
DELETE FROM outbox_event;
DELETE FROM admin_audit_log;

\if :{?clase}
DELETE FROM exercises;
DELETE FROM chapters;
DELETE FROM books;
DELETE FROM enrollments;
DELETE FROM school_classes; -- with their invite links, announcements and co-teachers
DELETE FROM invite_links;   -- the ones for teachers and parents, which have no class
\endif

-- Ids start again at 1 in every table that is now empty.
DO $$
DECLARE t text; seq text; empty boolean;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
            WHERE table_schema = 'public' AND column_name = 'id' LOOP
    seq := pg_get_serial_sequence(quote_ident(t), 'id');
    CONTINUE WHEN seq IS NULL;
    EXECUTE format('SELECT NOT EXISTS (SELECT 1 FROM %I)', t) INTO empty;
    IF empty THEN
      PERFORM setval(seq, 1, false);
    END IF;
  END LOOP;
END $$;

\echo '--- after clearing:'
SELECT email, role, status FROM users ORDER BY role, email;
SELECT (SELECT count(*) FROM quizzes) AS quizzes, (SELECT count(*) FROM quiz_attempts) AS attempts,
       (SELECT count(*) FROM assignments) AS homework, (SELECT count(*) FROM school_classes) AS classes,
       (SELECT count(*) FROM enrollments) AS enrollments;

COMMIT;
