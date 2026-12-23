-- The end of a school year: a class goes in the archive. Its students no longer see it and nothing new is given to it,
-- its grades stay readable. The name stays unique across all classes: the archived one takes its school year next to it
-- („8A (2025–2026)”), so „8A” is free for next year's class; name_before_archive gives the name back when the class is
-- taken out of the archive.
ALTER TABLE school_classes
    ADD COLUMN archived_at         TIMESTAMPTZ,
    ADD COLUMN name_before_archive VARCHAR(120),
    ADD CONSTRAINT ck_school_classes_archive CHECK ((archived_at IS NULL) = (name_before_archive IS NULL));
