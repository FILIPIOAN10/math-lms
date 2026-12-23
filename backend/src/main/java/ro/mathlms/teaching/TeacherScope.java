package ro.mathlms.teaching;

import jakarta.persistence.EntityManager;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.SecurityAuditLog;
import ro.mathlms.content.ClassArchiveException;
import ro.mathlms.content.ContentNotFoundException;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Which classes and tests the signed-in staff member may see and change. An ADMIN sees everything. A TEACHER works the
 * classes they own ({@code school_classes.teacher_id}) or co-teach ({@code class_teachers}, 7.5), with everything inside
 * them (books, chapters, exercises, enrolments, homework, class invite links), the students enrolled in them, and the
 * tests they wrote or that belong to / are given to those classes, with those tests' questions and attempts.
 *
 * <p>How much: the owner and a FULL co-teacher everything; a GRADE co-teacher only reads, and grades papers (the
 * {@code /api/admin/quiz/attempts/**} writes). A test the author shared with the school is read and copied by the other
 * teachers of that school, never changed. Read or write is told by the request's HTTP method, so each controller keeps
 * calling one {@code requireX}. Every miss is a {@link ContentNotFoundException} (404, same as a missing id): a guessed
 * id must not confirm that another teacher's class exists.
 *
 * <p>A class in the archive (V125) is only read, by an ADMIN too: changing it, or anything inside it, is a 409. Its
 * papers are still graded. Its students are no longer the teacher's: their pages open only through a class of this year.
 *
 * <p>Called by every {@code /api/admin/**} endpoint a TEACHER can reach, before the service runs. Outside a request
 * (scheduled jobs, tests that call services directly) nobody is signed in and nothing is restricted.
 */
@Component
@Transactional(readOnly = true)
public class TeacherScope {

    private static final String ADMIN = "ROLE_ADMIN";
    private static final String TEACHER = "ROLE_TEACHER";
    private static final Pattern GRADING = Pattern.compile("^/api/admin/quiz/attempts/\\d+/.*");
    private static final Pattern COPYING = Pattern.compile("^/api/admin/quizzes/\\d+/copy$");

    /** What the signed-in teacher may do with a class. */
    public enum Level { NONE, GRADE, FULL }

    private final EntityManager em;
    private final SecurityAuditLog securityAuditLog;

    public TeacherScope(EntityManager em, SecurityAuditLog securityAuditLog) {
        this.em = em;
        this.securityAuditLog = securityAuditLog;
    }

    /** True for a TEACHER who is not also an ADMIN: their view is limited to their classes and tests. */
    public boolean restricted() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && has(auth, TEACHER) && !has(auth, ADMIN);
    }

    /** The signed-in account's id (the owner given to a new class or test), or null outside a request. */
    public Long currentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getName() == null) {
            return null;
        }
        return em.createQuery("select u.id from User u where u.email = :email", Long.class)
                .setParameter("email", auth.getName()).getResultStream().findFirst().orElse(null);
    }

    /** The signed-in account's school (7.5), or null (none, or outside a request). */
    public Long currentSchoolId() {
        Long me = currentUserId();
        return me == null ? null : schoolOf(me);
    }

    /** A user's school, or null. */
    public Long schoolOf(Long userId) {
        List<?> rows = em.createNativeQuery("select school_id from users where id = :id")
                .setParameter("id", userId).getResultList();
        return rows.isEmpty() || rows.getFirst() == null ? null : ((Number) rows.getFirst()).longValue();
    }

    // --- single rows: 404 unless the teacher may ---

    public void requireClass(Long classId) {
        requireClassOf("SchoolClass", classId, "select c.id from SchoolClass c where c.id = :id");
    }

    /**
     * Owner, FULL co-teacher or ADMIN, whatever the HTTP method, a class in the archive too: managing the class's
     * teachers, renaming or deleting it, putting it in the archive and taking it out.
     */
    public void requireFullClass(Long classId) {
        if (restricted() && level(classId, currentUserId()) != Level.FULL) {
            denied("SchoolClass", classId);
            throw new ContentNotFoundException("SchoolClass", classId);
        }
    }

    public void requireBook(Long bookId) {
        requireClassOf("Book", bookId, "select b.schoolClass.id from Book b where b.id = :id");
    }

    public void requireChapter(Long chapterId) {
        requireClassOf("Chapter", chapterId, "select c.book.schoolClass.id from Chapter c where c.id = :id");
    }

    /** Any right on the chapter's class, whatever the HTTP method: enough to tag a question with it. */
    public void requireVisibleChapter(Long chapterId) {
        if (!restricted()) {
            return;
        }
        List<Long> classId = em.createQuery("select c.book.schoolClass.id from Chapter c where c.id = :id", Long.class)
                .setParameter("id", chapterId).getResultList();
        if (classId.isEmpty() || level(classId.getFirst(), currentUserId()) == Level.NONE) {
            denied("Chapter", chapterId);
            throw new ContentNotFoundException("Chapter", chapterId);
        }
    }

    public void requireExercise(Long exerciseId) {
        requireClassOf("Exercise", exerciseId, "select e.chapter.book.schoolClass.id from Exercise e where e.id = :id");
    }

    public void requireEnrollment(Long enrollmentId) {
        requireClassOf("Enrollment", enrollmentId, "select e.schoolClass.id from Enrollment e where e.id = :id");
    }

    public void requireAssignment(Long assignmentId) {
        requireClassOf("Assignment", assignmentId, "select a.schoolClass.id from Assignment a where a.id = :id");
    }

    public void requireQuiz(Long quizId) {
        if (restricted() && !mayUseQuiz(quizId)) {
            denied("Quiz", quizId);
            throw new ContentNotFoundException("Quiz", quizId);
        }
    }

    /** Only the test's author (or an ADMIN): sharing it with the school. */
    public void requireQuizAuthor(Long quizId) {
        if (!restricted()) {
            return;
        }
        List<Long> author = em.createQuery("select q.teacherId from Quiz q where q.id = :id", Long.class)
                .setParameter("id", quizId).getResultList();
        if (author.isEmpty() || !Objects.equals(author.getFirst(), currentUserId())) {
            denied("Quiz", quizId);
            throw new ContentNotFoundException("Quiz", quizId);
        }
    }

    public void requireQuizItem(Long itemId) {
        if (!restricted()) {
            return;
        }
        List<Long> quiz = em.createQuery("select i.quiz.id from QuizItem i where i.id = :id", Long.class)
                .setParameter("id", itemId).getResultList();
        if (quiz.isEmpty() || !mayUseQuiz(quiz.getFirst())) {
            denied("QuizItem", itemId);
            throw new ContentNotFoundException("QuizItem", itemId);
        }
    }

    /**
     * A paper: the test's author, or a teacher of a class the student is in and the test belongs to or was given to
     * (a GRADE co-teacher reads and grades it). Sharing a test with the school never opens its papers.
     */
    public void requireAttempt(Long attemptId) {
        if (!restricted()) {
            return;
        }
        Long me = currentUserId();
        List<Object[]> rows = em.createQuery("select a.quiz.id, a.quiz.teacherId, a.student.id from QuizAttempt a"
                + " where a.id = :id", Object[].class).setParameter("id", attemptId).getResultList();
        boolean allowed = false;
        if (!rows.isEmpty() && me != null) {
            Object[] row = rows.getFirst();
            allowed = Objects.equals(row[1], me)
                    || permits(bestLevel(classesOfQuizWithStudent((Long) row[0], (Long) row[2]), me));
        }
        if (!allowed) {
            denied("QuizAttempt", attemptId);
            throw new ContentNotFoundException("QuizAttempt", attemptId);
        }
    }

    /** A student who attends one of the teacher's classes now (a change needs a FULL right on one of them). */
    public void requireStudent(Long studentId) {
        if (!restricted()) {
            return;
        }
        Long me = currentUserId();
        List<Long> classes = em.createQuery("select e.schoolClass.id from Enrollment e where e.student.id = :student"
                + " and e.schoolClass.archivedAt is null", Long.class).setParameter("student", studentId).getResultList();
        if (me == null || !permits(bestLevel(classes, me))) {
            denied("User", studentId);
            throw new ContentNotFoundException("User", studentId);
        }
    }

    /** A class link of one of the teacher's classes, or a parent link of one of their students. */
    public void requireInviteLink(Long linkId) {
        if (!restricted()) {
            return;
        }
        Object[] row = em.createQuery("select sc.id, st.id from InviteLink l"
                        + " left join l.schoolClass sc left join l.student st where l.id = :id", Object[].class)
                .setParameter("id", linkId).getResultStream().findFirst()
                .orElse(null);
        if (row == null) {
            denied("InviteLink", linkId);
            throw new ContentNotFoundException("InviteLink", linkId);
        }
        if (row[0] != null) {
            requireClassOf("InviteLink", linkId, (Long) row[0]);
        } else if (row[1] != null) {
            requireStudent((Long) row[1]);
        } else {
            denied("InviteLink", linkId);
            throw new ContentNotFoundException("InviteLink", linkId);
        }
    }

    // --- lists: keep only what the teacher may see ---

    /** {@code items} unchanged for an ADMIN; for a TEACHER only those of a class they own or co-teach. */
    public <T> List<T> keepOwnedClasses(List<T> items, Function<T, Long> classId) {
        if (!restricted()) {
            return items;
        }
        Set<Long> mine = myClassIds();
        return items.stream().filter(item -> mine.contains(classId.apply(item))).toList();
    }

    /** {@code items} unchanged for an ADMIN; for a TEACHER only those of a test they wrote or of one of their classes. */
    public <T> List<T> keepOwnedQuizzes(List<T> items, Function<T, Long> quizId) {
        if (!restricted()) {
            return items;
        }
        Set<Long> mine = myQuizIds();
        return items.stream().filter(item -> mine.contains(quizId.apply(item))).toList();
    }

    /** {@code items} unchanged for an ADMIN; for a TEACHER only the students of {@link #myStudentIds()}. */
    public <T> List<T> keepOwnedStudents(List<T> items, Function<T, Long> studentId) {
        if (!restricted()) {
            return items;
        }
        Set<Long> students = myStudentIds();
        return items.stream().filter(item -> students.contains(studentId.apply(item))).toList();
    }

    /** The students who attend one of the signed-in teacher's classes now (owned or co-taught, not in the archive). */
    public Set<Long> myStudentIds() {
        Set<Long> classes = myClassIds();
        return classes.isEmpty() ? Set.of() : Set.copyOf(em.createQuery(
                "select e.student.id from Enrollment e where e.schoolClass.id in :classes"
                        + " and e.schoolClass.archivedAt is null", Long.class)
                .setParameter("classes", classes).getResultList());
    }

    /** The classes the signed-in teacher owns or co-teaches (any right), the archived ones too. */
    public Set<Long> myClassIds() {
        return classIdsOf(currentUserId());
    }

    /** The classes the signed-in teacher manages: owned, or co-taught with the FULL right ({@link #requireFullClass}). */
    public Set<Long> managedClassIds() {
        return classIds(currentUserId(), true);
    }

    /** The classes a teacher owns or co-teaches (any right), the archived ones too. */
    public Set<Long> classIdsOf(Long teacherId) {
        return classIds(teacherId, false);
    }

    private Set<Long> classIds(Long teacherId, boolean managed) {
        if (teacherId == null) {
            return Set.of();
        }
        Set<Long> ids = new HashSet<>(em.createQuery("select c.id from SchoolClass c where c.teacherId = :me", Long.class)
                .setParameter("me", teacherId).getResultList());
        for (Object id : em.createNativeQuery("select school_class_id from class_teachers where teacher_id = :me"
                + (managed ? " and permission = 'FULL'" : "")).setParameter("me", teacherId).getResultList()) {
            ids.add(((Number) id).longValue());
        }
        return ids;
    }

    /** The tests a teacher wrote, plus those that belong to or were given to one of their classes. */
    public Set<Long> myQuizIds() {
        Long me = currentUserId();
        if (me == null) {
            return Set.of();
        }
        Set<Long> ids = new HashSet<>(em.createQuery("select q.id from Quiz q where q.teacherId = :me", Long.class)
                .setParameter("me", me).getResultList());
        Set<Long> classes = classIdsOf(me);
        if (!classes.isEmpty()) {
            ids.addAll(em.createQuery("select q.id from Quiz q where q.schoolClass.id in :classes", Long.class)
                    .setParameter("classes", classes).getResultList());
            ids.addAll(em.createQuery("select a.quiz.id from Assignment a where a.schoolClass.id in :classes", Long.class)
                    .setParameter("classes", classes).getResultList());
        }
        return ids;
    }

    /** What a teacher may do with a class: the owner FULL, a co-teacher their permission, anyone else NONE. */
    public Level level(Long classId, Long teacherId) {
        if (classId == null || teacherId == null) {
            return Level.NONE;
        }
        List<Long> owner = em.createQuery("select c.teacherId from SchoolClass c where c.id = :id", Long.class)
                .setParameter("id", classId).getResultList();
        if (owner.isEmpty()) {
            return Level.NONE;
        }
        if (Objects.equals(owner.getFirst(), teacherId)) {
            return Level.FULL;
        }
        List<?> permission = em.createNativeQuery(
                        "select permission from class_teachers where school_class_id = :c and teacher_id = :t")
                .setParameter("c", classId).setParameter("t", teacherId).getResultList();
        return permission.isEmpty() ? Level.NONE : Level.valueOf((String) permission.getFirst());
    }

    // --- helpers ---

    private void requireClassOf(String what, Long id, String classQuery) {
        if (!restricted() && !writing()) {
            return;
        }
        List<Long> classId = em.createQuery(classQuery, Long.class).setParameter("id", id).getResultList();
        if (classId.isEmpty()) {
            if (!restricted()) {
                return; // an ADMIN's wrong id: the service says what is missing
            }
            denied(what, id);
            throw new ContentNotFoundException(what, id);
        }
        requireClassOf(what, id, classId.getFirst());
    }

    private void requireClassOf(String what, Long id, Long classId) {
        if (restricted()) {
            Long me = currentUserId();
            if (me == null || !permits(level(classId, me))) {
                denied(what, id);
                throw new ContentNotFoundException(what, id);
            }
        }
        if (writing()) { // after the right: another teacher's archived class stays a 404
            em.createQuery("select c.name from SchoolClass c where c.id = :id and c.archivedAt is not null", String.class)
                    .setParameter("id", classId).getResultStream().findFirst().ifPresent(name -> {
                        throw ClassArchiveException.readOnly(name);
                    });
        }
    }

    private boolean mayUseQuiz(Long quizId) {
        Long me = currentUserId();
        List<Object[]> rows = em.createNativeQuery(
                        "select q.teacher_id, q.school_class_id, q.shared_with_school, u.school_id from quizzes q"
                                + " left join users u on u.id = q.teacher_id where q.id = :id")
                .setParameter("id", quizId).getResultList();
        if (rows.isEmpty() || me == null) {
            return false;
        }
        Object[] row = rows.getFirst();
        if (row[0] != null && ((Number) row[0]).longValue() == me) {
            return true;
        }
        Set<Long> classes = new HashSet<>(em.createQuery("select a.schoolClass.id from Assignment a"
                + " where a.quiz.id = :q", Long.class).setParameter("q", quizId).getResultList());
        if (row[1] != null) {
            classes.add(((Number) row[1]).longValue());
        }
        Level level = bestLevel(classes, me);
        // a FULL co-teacher works the class's tests; a GRADE one reads them (and grades their papers)
        if (permits(level)) {
            return true;
        }
        boolean shared = Boolean.TRUE.equals(row[2]);
        Long authorSchool = row[3] == null ? null : ((Number) row[3]).longValue();
        return shared && authorSchool != null && authorSchool.equals(schoolOf(me)) && (!writing() || copying());
    }

    private List<Long> classesOfQuizWithStudent(Long quizId, Long studentId) {
        List<?> rows = em.createNativeQuery("""
                        select e.school_class_id from enrollments e
                         where e.student_id = :s
                           and (e.school_class_id = (select school_class_id from quizzes where id = :q)
                                or exists (select 1 from assignments a
                                            where a.quiz_id = :q and a.school_class_id = e.school_class_id))
                        """)
                .setParameter("s", studentId).setParameter("q", quizId).getResultList();
        return rows.stream().map(r -> ((Number) r).longValue()).toList();
    }

    private Level bestLevel(Iterable<Long> classIds, Long me) {
        Level best = Level.NONE;
        for (Long classId : classIds) {
            Level level = level(classId, me);
            if (level.ordinal() > best.ordinal()) {
                best = level;
            }
        }
        return best;
    }

    /** FULL does anything; GRADE reads, and writes only while grading papers. */
    private boolean permits(Level level) {
        return level == Level.FULL || (level == Level.GRADE && (!writing() || grading()));
    }

    private static HttpServletRequest request() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
                ? attributes.getRequest() : null;
    }

    private static boolean writing() {
        HttpServletRequest request = request();
        if (request == null) {
            return false;
        }
        String method = request.getMethod();
        return !("GET".equals(method) || "HEAD".equals(method) || "OPTIONS".equals(method));
    }

    private static boolean grading() {
        HttpServletRequest request = request();
        return request != null && GRADING.matcher(request.getRequestURI()).matches();
    }

    private static boolean copying() {
        HttpServletRequest request = request();
        return request != null && COPYING.matcher(request.getRequestURI()).matches();
    }

    private void denied(String type, Long id) {
        securityAuditLog.record(AuditAction.TEACHER_SCOPE_DENIED, currentUserId(),
                "Resursă " + type + ", id " + id + " — cerere ascunsă ca 404");
    }

    private static boolean has(Authentication auth, String authority) {
        return auth.getAuthorities().stream().anyMatch(a -> authority.equals(a.getAuthority()));
    }
}
