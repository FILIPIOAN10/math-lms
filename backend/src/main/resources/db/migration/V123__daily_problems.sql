-- „Problema zilei”: once the day's grile are done, the daily review ends with one problem solved on paper and compared
-- with its barem. One row per problem given to a student: a question of a test (item_id) or an exercise of the „Teme
-- recapitulative” collection (exercise_id). result is how it went in the student's own words, null until they say so; a
-- student has at most one such open row, so the problem on screen stays the same until it is finished. No grade and no
-- chapter level reads this table. Deleting the account, the question, the exercise or the chapter deletes its rows.
CREATE TABLE daily_problems (
    id          BIGSERIAL   PRIMARY KEY,
    student_id  BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    item_id     BIGINT      REFERENCES quiz_items (id) ON DELETE CASCADE,
    exercise_id BIGINT      REFERENCES recap_exercises (id) ON DELETE CASCADE,
    chapter_id  BIGINT      NOT NULL REFERENCES en_chapters (id) ON DELETE CASCADE,
    again       BOOLEAN     NOT NULL,
    given_at    TIMESTAMPTZ NOT NULL,
    result      VARCHAR(10) CHECK (result IN ('CORRECT', 'PARTIAL', 'WRONG')),
    answered_at TIMESTAMPTZ,
    CONSTRAINT ck_daily_problems_source CHECK ((item_id IS NULL) <> (exercise_id IS NULL)),
    CONSTRAINT ck_daily_problems_answer CHECK ((result IS NULL) = (answered_at IS NULL))
);

CREATE UNIQUE INDEX uq_daily_problems_open ON daily_problems (student_id) WHERE result IS NULL;
CREATE INDEX idx_daily_problems_student ON daily_problems (student_id, answered_at);
CREATE INDEX idx_daily_problems_item ON daily_problems (item_id);
CREATE INDEX idx_daily_problems_exercise ON daily_problems (exercise_id);
CREATE INDEX idx_daily_problems_chapter ON daily_problems (chapter_id);
