-- FULL reset of the DEV database to a clean slate for manual testing (never run it on production).
--
-- Deletes ALL content and quiz data: schools, classes, books, chapters, exercises, enrollments, quizzes,
-- items, options, hints, attempts, answers (and their photo pages), daily-review answers, homework, live lessons, paper
-- prints, what came out of them (mistakes notebook, daily problems, badges, notifications, reports, weekly digests),
-- messages, the students' goals, EN plans and formula sheets, invite links, queued emails, AI imports (from textbook
-- photos) and the teachers' journal (ids restart at 1).
-- Kept: the EN chapters with their lessons, photos and models, the culegere, the typical mistakes.
-- Deletes every user EXCEPT the six seed accounts below, which are (re)created ACTIVE with the
-- password Admin123!, no parent link and no Google link:
--   admin@mathlms.local          ADMIN
--   admin2fa@mathlms.local       ADMIN
--   profesor@mathlms.local       TEACHER
--   parinte@mathlms.local        PARENT
--   student.activ@mathlms.local  STUDENT
--   student.nou@mathlms.local    STUDENT
--
-- Run (from math-lms/):
--   PowerShell: Get-Content -Raw deploy\dev-reset.sql | docker exec -i mathlms-postgres psql -U mathlms -d mathlms
--   Git Bash:   docker exec -i mathlms-postgres psql -U mathlms -d mathlms < deploy/dev-reset.sql
-- Dry run (shows the result, changes nothing): replace the final COMMIT with ROLLBACK.
-- One transaction: any error rolls everything back.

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
DELETE FROM exercises;
DELETE FROM chapters;
DELETE FROM books;
DELETE FROM enrollments;
DELETE FROM school_classes; -- with their invite links, announcements and co-teachers
DELETE FROM invite_links;   -- the ones for teachers and parents, which have no class
DELETE FROM conversations;
DELETE FROM study_plan_steps;
DELETE FROM study_plan_pins;
DELETE FROM student_en_goals;
DELETE FROM daily_goals;
DELETE FROM student_formula_sheet;
DELETE FROM schools;

UPDATE users SET parent_id = NULL;
-- AM ADAUGAT CELE 2 CONTURI NOI AICI CA SĂ NU FIE ȘTERSE
DELETE FROM users WHERE email NOT IN ('admin@mathlms.local', 'admin2fa@mathlms.local', 'profesor@mathlms.local',
                                      'parinte@mathlms.local', 'student.activ@mathlms.local', 'student.nou@mathlms.local');

-- BCrypt hash of Admin123! (same as docs/TESTING.md section B).
INSERT INTO users (email, full_name, role, password, email_verified, status, requested_role,
                   parent_id, google_id, erased, erased_at) VALUES
  ('admin@mathlms.local',         'Prof Admin',    'ADMIN',   '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL, NULL, NULL, false, NULL),
  ('admin2fa@mathlms.local',      'Admin DoiFA',   'ADMIN',   '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL, NULL, NULL, false, NULL),
  ('profesor@mathlms.local',      'Ion Profesor',  'TEACHER', '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL, NULL, NULL, false, NULL),
  ('parinte@mathlms.local',       'Maria Parinte', 'PARENT',  '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL, NULL, NULL, false, NULL),
  ('student.activ@mathlms.local', 'Ana Student',   'STUDENT', '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL, NULL, NULL, false, NULL),
  ('student.nou@mathlms.local',   'Radu Nou',      'STUDENT', '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL, NULL, NULL, false, NULL)
ON CONFLICT (email) DO UPDATE SET
  full_name = EXCLUDED.full_name, role = EXCLUDED.role, password = EXCLUDED.password,
  email_verified = true, status = 'ACTIVE', requested_role = NULL, parent_id = NULL,
  google_id = NULL, erased = false, erased_at = NULL;

-- A student's account opens only with an agreement (V127): both have it on paper, for the AI functions too.
DELETE FROM student_consents;
UPDATE users SET consent_state = 'GIVEN', ai_consent = true WHERE role = 'STUDENT';
INSERT INTO student_consents (student_id, answered_by, answered_at, notice_version)
SELECT id, 'PAPER', now(), '2026-12-23' FROM users WHERE role = 'STUDENT';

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

\echo '--- after reset:'
SELECT email, role, status FROM users ORDER BY role, email;
SELECT (SELECT count(*) FROM school_classes) AS classes, (SELECT count(*) FROM quizzes) AS quizzes,
       (SELECT count(*) FROM quiz_attempts) AS attempts;

COMMIT;
