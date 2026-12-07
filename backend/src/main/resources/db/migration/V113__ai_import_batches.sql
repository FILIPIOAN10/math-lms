-- A long paper is read a few pages at a time: what is already read (and paid for) is kept, so a failed batch does not
-- lose the ones before it and "Încearcă din nou" goes on from the first page not read.
ALTER TABLE ai_imports
    ADD COLUMN pages_read INT NOT NULL DEFAULT 0,
    ADD COLUMN partial_items_json TEXT;

-- Readings finished before this: every page was read.
UPDATE ai_imports SET pages_read = page_count WHERE status = 'DONE';
