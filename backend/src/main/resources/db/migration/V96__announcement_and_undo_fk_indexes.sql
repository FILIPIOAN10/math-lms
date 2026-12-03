-- Every foreign key gets an index leading with it (SchemaIndexesTest): deleting a user or an author looks these up.
CREATE INDEX idx_announcement_reads_user_id ON announcement_reads (user_id);
CREATE INDEX idx_class_announcements_author_id ON class_announcements (author_id);
CREATE INDEX idx_quiz_items_deleted_by ON quiz_items (deleted_by) WHERE deleted_by IS NOT NULL;
