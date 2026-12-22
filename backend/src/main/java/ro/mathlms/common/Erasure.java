package ro.mathlms.common;

import java.util.List;

/** The account being erased, as it was before the erasure, and where a step lists the stored files to delete. */
public interface Erasure {

    long userId();

    /** The address the account had (the login sessions are kept under it). */
    String email();

    /** The name the account had, for the places that copied it into their own text. */
    String fullName();

    /** Lists files to delete once the erasure has committed; a rollback takes the list back. */
    void deleteFilesAfterCommit(String storageDir, List<String> names);
}
