-- Files of an erased account still to delete. Written in the same transaction as the erasure, so a crash or a failed
-- delete after the commit can no longer leave a photo behind: GdprFileDeletionJob works through the list and removes a
-- row only once its file is gone.
CREATE TABLE gdpr_file_deletion (
    storage_path TEXT NOT NULL,
    image_name   TEXT NOT NULL,
    PRIMARY KEY (storage_path, image_name)
);
