-- When the homework's "Temă nouă" bell rang (V86). A homework given now rings at once; one scheduled for later
-- (available_from) rings when that moment comes - AssignmentReleaseJob picks the rows still NULL whose release has
-- passed. NULL = not announced yet.
ALTER TABLE assignments ADD COLUMN announced_at TIMESTAMPTZ;

-- Homework students can already see counts as announced: the job must not ring old homework now.
-- Only the ones still scheduled for later stay NULL, so they ring when they appear.
UPDATE assignments SET announced_at = now() WHERE available_from IS NULL OR available_from <= now();

-- The job's lookup: the few rows still waiting for their release.
CREATE INDEX idx_assignments_unannounced ON assignments (available_from) WHERE announced_at IS NULL;
