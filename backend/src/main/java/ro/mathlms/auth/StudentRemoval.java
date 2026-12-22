package ro.mathlms.auth;

/** „Șterge elevul” on the Elevi page: the account goes the way the GDPR erasure takes it. */
public interface StudentRemoval {

    /** Only a student's account can be removed this way; anything else is a 404. */
    void removeStudent(Long studentId);
}
