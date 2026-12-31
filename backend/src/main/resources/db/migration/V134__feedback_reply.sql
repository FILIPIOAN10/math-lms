-- The admin's answer to „Spune-ne ce nu merge”, for the person who wrote.
ALTER TABLE feedback ADD COLUMN reply TEXT;
ALTER TABLE feedback ADD COLUMN replied_at TIMESTAMPTZ;
