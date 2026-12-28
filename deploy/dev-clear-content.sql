-- Empties the DEV database of what was created while testing, keeping EVERY account (never run it on production).
--
-- Deletes: schools, classes, books, chapters, exercises, enrollments, quizzes, items, options, hints, attempts, answers
-- (and their photo pages), daily-review answers, homework, live lessons, paper prints, what came out of them (mistakes
-- notebook, daily problems, badges, notifications, reports, weekly digests), messages, the students' EN plans, invite links,
-- queued emails, AI imports and the teachers' journal (ids restart at 1).
-- Kept, unlike deploy/dev-reset.sql: all users with their passwords, Google links, 2FA and parent links.
-- Also kept: the EN chapters with their lessons, photos and models, the culegere, the typical mistakes, the saved comments.
--
-- Run (from math-lms/):
--   PowerShell: Get-Content -Raw deploy\dev-clear-content.sql | docker exec -i mathlms-postgres psql -U mathlms -d mathlms
--   Git Bash:   docker exec -i mathlms-postgres psql -U mathlms -d mathlms < deploy/dev-clear-content.sql
-- Dry run (shows the result, changes nothing): replace the final COMMIT with ROLLBACK.
-- One transaction: any error rolls everything back.

\set ON_ERROR_STOP on
BEGIN;

\echo '--- before:'
SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM school_classes) AS classes,
       (SELECT count(*) FROM quizzes) AS quizzes, (SELECT count(*) FROM quiz_attempts) AS attempts;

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
DELETE FROM exercises;
DELETE FROM chapters;
DELETE FROM books;
DELETE FROM enrollments;
DELETE FROM school_classes; -- with their invite links, announcements and co-teachers
DELETE FROM invite_links;   -- the ones for teachers and parents, which have no class
DELETE FROM conversations;
DELETE FROM study_plan_steps;
DELETE FROM study_plan_pins;
DELETE FROM schools;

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

\echo '--- after:'
SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM school_classes) AS classes,
       (SELECT count(*) FROM quizzes) AS quizzes, (SELECT count(*) FROM quiz_attempts) AS attempts;

COMMIT;
