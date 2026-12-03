-- 3.4 Focus mode: a test can count how often the student left it (switched tab / app) while it ran - meant for the EN
-- mock exams, set by the teacher when publishing (off by default: most tests are practice for a reason). The count is
-- informative only: it never changes a grade.
ALTER TABLE quizzes ADD COLUMN track_focus_loss BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE quiz_attempts ADD COLUMN focus_lost_count INTEGER NOT NULL DEFAULT 0;
