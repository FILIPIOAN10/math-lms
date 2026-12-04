-- 7.2: differentiated homework. One homework for a class on some EN chapters, but each student gets their own test,
-- its questions matched to their level (1-3) on those chapters. Each student's test is given to them alone through a
-- catch-up homework (assignment_students, V59), so deadlines, progress, reminders and grading work unchanged;
-- differentiated_homework ties those homeworks together for the teacher. The level is never shown to the student.
CREATE TABLE differentiated_homework (
    id              BIGSERIAL PRIMARY KEY,
    school_class_id BIGINT       NOT NULL REFERENCES school_classes (id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    question_count  INT          NOT NULL CHECK (question_count BETWEEN 1 AND 30),
    chapter_ids     BIGINT[]     NOT NULL,
    due_at          TIMESTAMPTZ  NOT NULL,
    created_by      BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_differentiated_homework_school_class_id ON differentiated_homework (school_class_id);
CREATE INDEX idx_differentiated_homework_created_by ON differentiated_homework (created_by);

ALTER TABLE assignments ADD COLUMN differentiated BOOLEAN NOT NULL DEFAULT FALSE;

-- One row per student: their homework (a catch-up homework for them alone), their own test and their level.
-- A test listed here is that student's only: no other student sees or opens it.
CREATE TABLE assignment_student_quizzes (
    assignment_id    BIGINT   NOT NULL REFERENCES assignments (id) ON DELETE CASCADE,
    student_id       BIGINT   NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    quiz_id          BIGINT   NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
    homework_id      BIGINT   NOT NULL REFERENCES differentiated_homework (id) ON DELETE CASCADE,
    level            SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 3),
    level_overridden BOOLEAN  NOT NULL DEFAULT FALSE,
    PRIMARY KEY (assignment_id, student_id)
);
CREATE INDEX idx_asq_student ON assignment_student_quizzes (student_id);
CREATE UNIQUE INDEX idx_asq_quiz ON assignment_student_quizzes (quiz_id);
CREATE INDEX idx_asq_homework ON assignment_student_quizzes (homework_id);
