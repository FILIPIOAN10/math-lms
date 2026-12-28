package ro.mathlms.content;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import ro.mathlms.teaching.TeacherScope;

/**
 * Who may READ which part of the content tree (class → book → chapter → exercise).
 *
 * <p>A STUDENT only reads content of the classes they are enrolled in, a PARENT only the classes one
 * of their linked children is enrolled in; a TEACHER only their own classes (through {@link TeacherScope}); ADMIN is
 * not restricted. Anybody else (a PRINCIPAL, who reads only the numbers of {@code /api/principal}) reads nothing here.
 * Every miss is
 * a {@link ContentNotFoundException} (404, same as a missing id): a guessed id must not confirm that
 * another class's book or exercise exists. Writes are staff-only and check {@link TeacherScope} directly.
 */
@Component
public class ContentAccess {

    private static final String STUDENT_AUTHORITY = "ROLE_STUDENT";
    private static final String PARENT_AUTHORITY = "ROLE_PARENT";
    private static final String TEACHER_AUTHORITY = "ROLE_TEACHER";
    private static final String ADMIN_AUTHORITY = "ROLE_ADMIN";

    private final UserRepository userRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final BookRepository bookRepository;
    private final ChapterRepository chapterRepository;
    private final ExerciseRepository exerciseRepository;
    private final TeacherScope teacherScope;

    public ContentAccess(UserRepository userRepository, EnrollmentRepository enrollmentRepository,
                         BookRepository bookRepository, ChapterRepository chapterRepository,
                         ExerciseRepository exerciseRepository, TeacherScope teacherScope) {
        this.userRepository = userRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.bookRepository = bookRepository;
        this.chapterRepository = chapterRepository;
        this.exerciseRepository = exerciseRepository;
        this.teacherScope = teacherScope;
    }

    public boolean isStudent(Authentication authentication) {
        return hasAuthority(authentication, STUDENT_AUTHORITY);
    }

    public boolean isParent(Authentication authentication) {
        return hasAuthority(authentication, PARENT_AUTHORITY);
    }

    /** Works with the content: an admin all of it, a teacher what {@link TeacherScope} leaves them. */
    public boolean isStaff(Authentication authentication) {
        return hasAuthority(authentication, ADMIN_AUTHORITY) || hasAuthority(authentication, TEACHER_AUTHORITY);
    }

    /** Everybody but the staff: a new role reads nothing until it is given something. */
    public boolean isRestricted(Authentication authentication) {
        return !isStaff(authentication);
    }

    private static boolean hasAuthority(Authentication authentication, String wanted) {
        return authentication.getAuthorities().stream()
                .anyMatch(authority -> wanted.equals(authority.getAuthority()));
    }

    public void checkClass(Long classId, Authentication authentication) {
        teacherScope.requireClass(classId); // a TEACHER reads only their own classes; a no-op for everyone else
        if (isRestricted(authentication)) {
            requireEnrolled(classId, authentication, "SchoolClass", classId);
        }
    }

    public void checkBook(Long bookId, Authentication authentication) {
        teacherScope.requireBook(bookId);
        if (isRestricted(authentication)) {
            Long classId = bookRepository.findClassIdById(bookId)
                    .orElseThrow(() -> new ContentNotFoundException("Book", bookId));
            requireEnrolled(classId, authentication, "Book", bookId);
        }
    }

    public void checkChapter(Long chapterId, Authentication authentication) {
        teacherScope.requireChapter(chapterId);
        if (isRestricted(authentication)) {
            Long classId = chapterRepository.findClassIdById(chapterId)
                    .orElseThrow(() -> new ContentNotFoundException("Chapter", chapterId));
            requireEnrolled(classId, authentication, "Chapter", chapterId);
        }
    }

    public void checkExercise(Long exerciseId, Authentication authentication) {
        teacherScope.requireExercise(exerciseId);
        if (isRestricted(authentication)) {
            Long classId = exerciseRepository.findClassIdById(exerciseId)
                    .orElseThrow(() -> new ContentNotFoundException("Exercise", exerciseId));
            requireEnrolled(classId, authentication, "Exercise", exerciseId);
        }
    }

    /**
     * Throws "No {what} with id {id}" — identical to a genuinely missing row — unless the caller may
     * read the class: a student must attend it, a parent must have a child who does (not once it is in the archive);
     * nobody else may.
     */
    private void requireEnrolled(Long classId, Authentication authentication, String what, Long id) {
        User user = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ContentNotFoundException(what, id));
        boolean allowed = isStudent(authentication)
                ? enrollmentRepository.attends(user.getId(), classId)
                : isParent(authentication) && enrollmentRepository.childAttends(user.getId(), classId);
        if (!allowed) {
            throw new ContentNotFoundException(what, id);
        }
    }
}
