-- Accounts the Selenium E2E suite logs in with (password of all = Admin123!). TEST DATA ONLY:
-- never load this into a real production database. Idempotent.
INSERT INTO users (email, full_name, role, password, email_verified, status, requested_role) VALUES
 ('admin@mathlms.local',        'Prof Admin',    'ADMIN',   '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('admin2fa@mathlms.local',     'Admin DoiFA',   'ADMIN',   '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('profesor@mathlms.local',     'Ion Profesor',  'TEACHER', '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('parinte@mathlms.local',      'Maria Parinte', 'PARENT',  '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('student.activ@mathlms.local','Ana Student',   'STUDENT', '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', NULL),
 ('student.nou@mathlms.local',  'Radu Nou',       NULL,     '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'PENDING_APPROVAL', 'STUDENT')
ON CONFLICT (email) DO NOTHING;
-- The seed accounts are made after the migrations, so V88's "everyone already here has seen the tour" misses them:
-- mark the guided tour as done, or its "1 din 5" bubble covers the page the tests click on. (Accounts a test makes
-- itself still get the tour, as a newcomer would.)
UPDATE users SET tour_completed_at = now()
WHERE tour_completed_at IS NULL
  AND email IN ('admin@mathlms.local', 'admin2fa@mathlms.local', 'profesor@mathlms.local', 'parinte@mathlms.local',
                'student.activ@mathlms.local', 'student.nou@mathlms.local');
