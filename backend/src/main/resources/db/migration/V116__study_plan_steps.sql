-- „Planul până la EN": the steps of a chapter a student has done - the lesson read, a practice round, the mini test
-- passed - so the plan's "Azi" and the home page point at the next step instead of always the first. One row per
-- student, chapter and step, holding the last time it was done; the plan counts a step as done for 7 days, so a
-- chapter that stays in the plan comes round again. Deleting the chapter or the account deletes its rows.
CREATE TABLE study_plan_steps (
    student_id BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    chapter_id BIGINT      NOT NULL REFERENCES en_chapters (id) ON DELETE CASCADE,
    step       VARCHAR(16) NOT NULL CHECK (step IN ('LESSON', 'PRACTICE', 'MINI_TEST')),
    done_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (student_id, chapter_id, step)
);

CREATE INDEX idx_study_plan_steps_chapter ON study_plan_steps (chapter_id);
