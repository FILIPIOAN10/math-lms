-- FULL reset of the DEV database to a clean slate for manual testing (never run it on production).
--
-- Deletes ALL content and quiz data: classes, books, chapters, exercises, enrollments, quizzes,
-- items, options, hints, attempts, answers (and their photo pages), daily-review answers, homework, invite links,
-- queued emails, AI imports (from textbook photos) and the teachers' journal
-- (ids restart at 1).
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

UPDATE users SET parent_id = NULL, invite_link_id = NULL;

TRUNCATE review_answers, response_part_points, response_photos, item_responses, ai_grade_proposals, ai_barem_reads, quiz_attempts, quiz_item_hints, quiz_options,
         quiz_item_parts, quiz_items, assignments,
         quizzes, exercises, chapters, books, enrollments, outbox_event, ai_imports, admin_audit_log
         RESTART IDENTITY;

-- users references invite_links and invite_links references school_classes: TRUNCATE refuses a table that a table
-- outside the list references (users is kept), so these two are deleted and their ids restarted by hand.
DELETE FROM invite_links;
DELETE FROM school_classes;
ALTER TABLE invite_links ALTER COLUMN id RESTART WITH 1;
ALTER TABLE school_classes ALTER COLUMN id RESTART WITH 1;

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

\echo '--- after reset:'
SELECT email, role, status FROM users ORDER BY role, email;
SELECT (SELECT count(*) FROM school_classes) AS classes, (SELECT count(*) FROM quizzes) AS quizzes,
       (SELECT count(*) FROM quiz_attempts) AS attempts;

COMMIT;