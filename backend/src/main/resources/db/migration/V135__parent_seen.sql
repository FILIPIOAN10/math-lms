-- „Am văzut”: when the parent confirmed they saw the graded test / the report for the parents' meeting. NULL = not yet,
-- also after the grade was corrected or the report sent again: what they confirmed is no longer what is there.
ALTER TABLE quiz_attempts ADD COLUMN parent_seen_at TIMESTAMPTZ;
ALTER TABLE progress_reports ADD COLUMN parent_seen_at TIMESTAMPTZ;
