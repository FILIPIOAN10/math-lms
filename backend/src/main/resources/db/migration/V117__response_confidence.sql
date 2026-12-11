-- How sure the student said they were of a grilă answer on a test with no timer (most homework): GUESS ("Am ghicit"),
-- THINK ("Cred că da") or SURE ("Știu sigur"), as in the daily review (V68). NULL = not tapped, a timed test (never
-- asked there), or any answer before this migration. Never part of a grade: it only feeds the teacher's per-option
-- statistics. A new answer to the same question replaces it. Adding a nullable column with no default does not
-- rewrite the table.
ALTER TABLE item_responses ADD COLUMN confidence VARCHAR(10);

ALTER TABLE item_responses ADD CONSTRAINT chk_item_responses_confidence
    CHECK (confidence IS NULL OR confidence IN ('GUESS', 'THINK', 'SURE'));
