-- One row per AI read started (a re-read of the same answer included): the daily limit counts these,
-- because a re-read reuses its proposal row and clears its started_at. Rows older than two days are purged.
CREATE TABLE ai_grade_runs (
    id BIGSERIAL PRIMARY KEY,
    started_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_ai_grade_runs_started ON ai_grade_runs (started_at);
