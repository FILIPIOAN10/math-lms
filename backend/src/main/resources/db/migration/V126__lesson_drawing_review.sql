-- Which lesson drawings students may see, and who said so. The import (tutor/scripts/publish_lessons.py) puts every
-- drawing in: one the automatic check accepted (it holds its marks and matched the book, V77) comes in approved, the
-- others wait for the teacher, who compares each with its book page on "Desene de aprobat". Only an approved drawing
-- reaches students; in place of any other the lesson points at the page of the book.
ALTER TABLE en_photo_drawings
    -- The drawings already here start as pending: nothing in the database says which of them the check accepted.
    ADD COLUMN status     VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    -- The last time a person decided about this figure; empty while only the check has. It stays on a drawing that is
    -- pending again because a later import changed its picture: the check no longer approves that figure by itself.
    ADD COLUMN decided_by BIGINT      REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN decided_at TIMESTAMPTZ,
    ADD CONSTRAINT ck_en_photo_drawings_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    -- The check alone never rejects, and nobody is named without a decision.
    ADD CONSTRAINT ck_en_photo_drawings_decided
        CHECK (decided_at IS NOT NULL OR (status <> 'REJECTED' AND decided_by IS NULL));

-- Every foreign key has its index (SchemaIndexesTest): deleting a user looks here.
CREATE INDEX idx_en_photo_drawings_decided_by ON en_photo_drawings (decided_by);
