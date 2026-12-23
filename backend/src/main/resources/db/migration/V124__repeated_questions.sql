-- „Întrebări din capitole mai vechi”: a homework may ask a question of an older test again. The copy says which question
-- it repeats, so the student has it once in the daily review, in the mistakes notebook and in their practice. Only a
-- link: deleting the older test leaves the copy whole, as a question of its own.
ALTER TABLE quiz_items ADD COLUMN repeats_item_id BIGINT REFERENCES quiz_items (id) ON DELETE SET NULL;

-- Few rows have it; the index serves the SET NULL on delete.
CREATE INDEX idx_quiz_items_repeats_item ON quiz_items (repeats_item_id) WHERE repeats_item_id IS NOT NULL;
