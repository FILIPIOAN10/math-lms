-- The dictionary: a term and what it means, the same for everyone. The chapter says where it is taught; the term stays
-- when that chapter goes.
CREATE TABLE glossary_terms (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    term          VARCHAR(80)   NOT NULL,
    definition    VARCHAR(1000) NOT NULL,
    en_chapter_id BIGINT        REFERENCES en_chapters (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX uq_glossary_term ON glossary_terms (lower(term));
CREATE INDEX idx_glossary_chapter ON glossary_terms (en_chapter_id);
