-- „Bilet de ieșire”: the three questions of a live session at the end of a lesson, copied into a test of their own. It is
-- never published and stays out of every list of tests, like a student's simulation; its answers count like any other.
ALTER TABLE quizzes ADD COLUMN exit_ticket BOOLEAN NOT NULL DEFAULT false;
