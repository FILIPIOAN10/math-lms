-- The folders a teacher sorts the list „Teste" into, in one another as deep as they like. Each teacher has their own: a
-- test two of them work with lies in a folder of each, so the folder is not a column of the test.
CREATE TABLE quiz_folders (
    id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id  BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    parent_id BIGINT       REFERENCES quiz_folders (id),
    name      VARCHAR(100) NOT NULL
);

CREATE INDEX idx_quiz_folders_owner ON quiz_folders (owner_id);
CREATE INDEX idx_quiz_folders_parent ON quiz_folders (parent_id);

-- A test lies in one folder of a teacher, or in none (no row).
CREATE TABLE quiz_folder_tests (
    owner_id  BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    quiz_id   BIGINT NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
    folder_id BIGINT NOT NULL REFERENCES quiz_folders (id) ON DELETE CASCADE,
    PRIMARY KEY (owner_id, quiz_id)
);

CREATE INDEX idx_quiz_folder_tests_quiz ON quiz_folder_tests (quiz_id);
CREATE INDEX idx_quiz_folder_tests_folder ON quiz_folder_tests (folder_id);
