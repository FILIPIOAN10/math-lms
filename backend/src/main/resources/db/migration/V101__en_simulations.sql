-- 6.3 Simulare EN: a 120-minute paper generated from the bank for one student (I: 6 grile, II: 6 short answers,
-- III: 6 problems), its time per question, and how a class grades SUBIECTUL III (the student against the barem, or
-- the teacher).
ALTER TABLE quiz_attempts
    ADD COLUMN simulation             BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN simulation_seed        BIGINT,
    ADD COLUMN simulation_self_graded BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX idx_quiz_attempts_student_simulation ON quiz_attempts (student_id, started_at) WHERE simulation;

CREATE TABLE item_time_spent (
    attempt_id BIGINT NOT NULL REFERENCES quiz_attempts (id) ON DELETE CASCADE,
    item_id    BIGINT NOT NULL REFERENCES quiz_items (id) ON DELETE CASCADE,
    seconds    INT    NOT NULL DEFAULT 0 CHECK (seconds >= 0),
    PRIMARY KEY (attempt_id, item_id)
);
-- Every foreign key gets an index leading with it (SchemaIndexesTest); attempt_id leads the primary key.
CREATE INDEX idx_item_time_spent_item_id ON item_time_spent (item_id);

ALTER TABLE school_classes
    ADD COLUMN simulation_grading   VARCHAR(12) NOT NULL DEFAULT 'SELF' CHECK (simulation_grading IN ('SELF', 'TEACHER')),
    ADD COLUMN simulations_per_week SMALLINT    NOT NULL DEFAULT 2 CHECK (simulations_per_week BETWEEN 0 AND 14);
