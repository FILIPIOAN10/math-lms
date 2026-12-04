-- 7.1: live mode in class. The teacher runs a test question by question on the projector; the class's students join
-- with a 6-digit code and answer on their phones. The live state (phase, current question, deadline) is in Redis;
-- this keeps the session and every answer, for the report and for each student's history.
CREATE TABLE live_sessions (
    id              BIGSERIAL PRIMARY KEY,
    teacher_id      BIGINT      REFERENCES users (id) ON DELETE SET NULL,
    school_class_id BIGINT      NOT NULL REFERENCES school_classes (id) ON DELETE CASCADE,
    quiz_id         BIGINT      NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
    code            VARCHAR(6)  NOT NULL CHECK (code ~ '^[0-9]{6}$'),
    timer_seconds   INT         CHECK (timer_seconds IS NULL OR timer_seconds BETWEEN 10 AND 600),
    leaderboard     BOOLEAN     NOT NULL DEFAULT FALSE,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ
);
-- a code names one session while it runs; an ended session gives its code back
CREATE UNIQUE INDEX uk_live_code_active ON live_sessions (code) WHERE ended_at IS NULL;
CREATE INDEX idx_live_sessions_teacher_id ON live_sessions (teacher_id);
CREATE INDEX idx_live_sessions_school_class_id ON live_sessions (school_class_id);
CREATE INDEX idx_live_sessions_quiz_id ON live_sessions (quiz_id);

CREATE TABLE live_answers (
    session_id  BIGINT       NOT NULL REFERENCES live_sessions (id) ON DELETE CASCADE,
    item_id     BIGINT       NOT NULL REFERENCES quiz_items (id) ON DELETE CASCADE,
    student_id  BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    option_id   BIGINT       REFERENCES quiz_options (id) ON DELETE SET NULL,
    value_text  VARCHAR(200),
    correct     BOOLEAN      NOT NULL,
    ms_taken    INT,
    answered_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, item_id, student_id) -- one answer per question: the first one stays
);
CREATE INDEX idx_live_answers_item_id ON live_answers (item_id);
CREATE INDEX idx_live_answers_student_id ON live_answers (student_id);
CREATE INDEX idx_live_answers_option_id ON live_answers (option_id);

-- At the end each participant gets a practice attempt with their answers (it feeds mastery, never the gradebook);
-- this says which session it came from.
ALTER TABLE quiz_attempts ADD COLUMN live_session_id BIGINT REFERENCES live_sessions (id) ON DELETE SET NULL;
CREATE INDEX idx_quiz_attempts_live_session_id ON quiz_attempts (live_session_id);
