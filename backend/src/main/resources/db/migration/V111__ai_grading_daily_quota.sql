-- The AI grading's daily limit is app-wide: one row per school day, taken one read at a time in the same statement
-- (AiGradeProposalRepository.reserveDailyRun), so two workers cannot both take the last read of the day.
CREATE TABLE ai_grading_daily_quota (
    quota_day DATE PRIMARY KEY,
    used      BIGINT NOT NULL CHECK (used >= 0)
);

INSERT INTO ai_grading_daily_quota (quota_day, used)
SELECT (started_at AT TIME ZONE 'Europe/Bucharest')::date, count(*)
  FROM ai_grade_runs GROUP BY 1;
