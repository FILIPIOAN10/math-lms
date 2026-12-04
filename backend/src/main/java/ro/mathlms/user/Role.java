package ro.mathlms.user;

/**
 * ADMIN runs the platform (accounts, approvals, journal, shared EN pages) and sees every class; TEACHER sees and changes
 * only the classes they own ({@code teacher_id}) or co-teach ({@code class_teachers}) and their tests; STUDENT and
 * PARENT are the learners' side; PRINCIPAL reads their school's numbers.
 */
public enum Role {
    ADMIN,
    TEACHER,
    STUDENT,
    PARENT,
    /** 7.5: a school's principal - reads the numbers of their school's classes, changes nothing. */
    PRINCIPAL
}
