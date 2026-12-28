-- The class ClassLoadTest signs in with: 40 students (it uses 30 by default, -Dload.students), password Admin123!.
-- TEST DATA ONLY, like e2e-seed.sql, which goes first: never load this into a real database. Idempotent.
-- Taken away by deploy/dev-cleanup-e2e.sql, with the accounts of the other tests.
INSERT INTO users (email, full_name, role, password, email_verified, status, tour_completed_at, consent_state)
SELECT 'e2e.load.' || n || '@mathlms.test', 'E2E Incarcare ' || n, 'STUDENT',
       '$2b$10$m4o.4XuUThq9WDeJynErLuS5nirO61RZ8TUGYT6N7uqrGUIjNBouy', true, 'ACTIVE', now(), 'GIVEN'
FROM generate_series(1, 40) n
ON CONFLICT (email) DO NOTHING;
INSERT INTO student_consents (student_id, answered_by, answered_at, notice_version)
SELECT id, 'PAPER', now(), '2026-12-23' FROM users WHERE email LIKE 'e2e.load.%@mathlms.test'
ON CONFLICT (student_id) DO NOTHING;
