-- 4.1 Test templates: a template is a quiz the teacher keeps to start new tests from ("Salvează ca șablon").
-- It never shows in the test list, is never published (so no student sees it) and is copied, not edited, to make a test.
ALTER TABLE quizzes ADD COLUMN is_template BOOLEAN NOT NULL DEFAULT FALSE;
