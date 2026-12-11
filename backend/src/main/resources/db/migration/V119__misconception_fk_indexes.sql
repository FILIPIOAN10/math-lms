-- V118 left two foreign keys of misconceptions without an index leading with them (SchemaIndexesTest). Deleting an
-- EN chapter or a user sets these columns to NULL, which without an index scans the whole table under a lock.
CREATE INDEX idx_misconceptions_en_chapter ON misconceptions (en_chapter_id);
CREATE INDEX idx_misconceptions_created_by ON misconceptions (created_by);
