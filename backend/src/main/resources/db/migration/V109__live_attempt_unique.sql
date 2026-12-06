-- One practice attempt per student per live session: a double tap on "Încheie" could write two.
-- Any duplicate left by that (the newer ones) goes, with its responses (item_responses does not cascade).
CREATE TEMPORARY TABLE live_attempt_duplicates ON COMMIT DROP AS
SELECT a.id FROM quiz_attempts a JOIN quiz_attempts b
    ON a.live_session_id = b.live_session_id AND a.student_id = b.student_id AND a.id > b.id;

DELETE FROM item_responses WHERE attempt_id IN (SELECT id FROM live_attempt_duplicates);
DELETE FROM quiz_attempts WHERE id IN (SELECT id FROM live_attempt_duplicates);

CREATE UNIQUE INDEX uk_quiz_attempts_live_student
    ON quiz_attempts (live_session_id, student_id) WHERE live_session_id IS NOT NULL;
