-- 6.3 Simulare EN: each simulation is a test of its own, made for one student (and a one-student homework, so they
-- can come back to it). Marked on the test, so the teacher's Teste, Teme and calendar leave them out: a class doing
-- two a week would bury the real homework. The teacher reads them under „Simulări EN” on the student's page.
ALTER TABLE quizzes ADD COLUMN simulation BOOLEAN NOT NULL DEFAULT FALSE;

-- The simulations so far: the tests a simulation attempt was started on (the paper is drawn and started at once).
UPDATE quizzes q SET simulation = TRUE
 WHERE EXISTS (SELECT 1 FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.simulation);
