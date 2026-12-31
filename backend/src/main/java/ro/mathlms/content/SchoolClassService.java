package ro.mathlms.content;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.audit.AuditText;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/** CRUD for school classes. Writes are transactional (and journalled); uniqueness of name is checked up front. */
@Service
public class SchoolClassService {

    private final SchoolClassRepository repository;
    private final AuditLog auditLog;
    private final TeacherScope scope;
    private final UserRepository userRepository;
    private final ClassTestRemoval classTests;
    private final CoTeachersOfOtherSchools coTeachers;

    public SchoolClassService(SchoolClassRepository repository, AuditLog auditLog, TeacherScope scope,
                              UserRepository userRepository, ClassTestRemoval classTests,
                              CoTeachersOfOtherSchools coTeachers) {
        this.coTeachers = coTeachers;
        this.classTests = classTests;
        this.repository = repository;
        this.auditLog = auditLog;
        this.scope = scope;
        this.userRepository = userRepository;
    }

    /** The classes of this school year; the archive has its own list ({@link ClassArchiveService#archived()}). */
    public List<SchoolClass> list() {
        return repository.findByArchivedAtIsNull().stream()
                .sorted(Comparator.comparing(SchoolClass::getName, NaturalOrder.BY_NAME)).toList();
    }

    /** The class cards' numbers (see {@link SchoolClassRepository#summaries()}), for every class, archived ones too. */
    public List<ClassSummaryDto> summaries() {
        return repository.summaries().stream().map(ClassSummaryDto::from).toList();
    }

    public SchoolClass get(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new ContentNotFoundException("SchoolClass", id));
    }

    @Transactional
    public SchoolClass create(String name, String description) {
        if (repository.existsByName(name)) {
            throw new DuplicateContentException("Există deja o clasă cu numele „" + name + "”.");
        }
        return create(new SchoolClass(name, description));
    }

    /** „Clasă de probă", or „Clasă de probă 2" while another teacher has the plain name (names are unique). */
    @Transactional
    public SchoolClass createDemo(String name, String description) {
        String free = Stream.iterate(1, n -> n + 1).map(n -> n == 1 ? name : name + " " + n)
                .filter(candidate -> !repository.existsByName(candidate)).findFirst().orElseThrow();
        return create(SchoolClass.demo(free, description));
    }

    private SchoolClass create(SchoolClass schoolClass) {
        schoolClass.assignTeacher(scope.currentUserId()); // whoever creates the class owns it
        SchoolClass saved = repository.save(schoolClass);
        if (saved.getTeacherId() != null) {
            repository.placeInSchoolOf(saved.getId(), saved.getTeacherId());
        }
        auditLog.record(AuditEvent.of(AuditAction.CLASS_CREATED, saved.getId(), saved.getName()));
        return saved;
    }

    /**
     * Hands a class (with its books, homework and invite links) to another teacher — an ADMIN's decision. The new owner
     * must be an active TEACHER or ADMIN. The class goes to their school, without the co-teachers of the old one.
     */
    @Transactional
    public SchoolClass assignTeacher(Long id, Long teacherId) {
        SchoolClass schoolClass = get(id);
        User teacher = userRepository.findById(teacherId)
                .filter(u -> !u.isErased() && u.getStatus() == AccountStatus.ACTIVE)
                .filter(u -> u.getRole() == Role.TEACHER || u.getRole() == Role.ADMIN)
                .orElseThrow(() -> new ContentNotFoundException("Teacher", teacherId));
        schoolClass.assignTeacher(teacher.getId());
        auditLog.record(AuditEvent.of(AuditAction.CLASS_UPDATED, id, schoolClass.getName())
                .about(teacher).details("clasa a fost dată altui profesor")); // the name lives on the user row only
        SchoolClass saved = repository.save(schoolClass);
        repository.moveToSchoolOf(id, teacher.getId());
        coTeachers.removeFrom(id);
        return saved;
    }

    @Transactional
    public SchoolClass update(Long id, String name, String description) {
        SchoolClass schoolClass = get(id);
        if (!schoolClass.getName().equals(name) && repository.existsByName(name)) {
            throw new DuplicateContentException("Există deja o clasă cu numele „" + name + "”.");
        }
        String oldName = schoolClass.getName();
        schoolClass.update(name, description);
        SchoolClass saved = repository.save(schoolClass);
        auditLog.record(AuditEvent.of(AuditAction.CLASS_UPDATED, id, schoolClass.getName())
                .details(AuditText.renamedFrom(oldName, schoolClass.getName())));
        return saved;
    }

    @Transactional
    public void delete(Long id) {
        delete(id, false);
    }

    /**
     * Books and class-only quizzes block the delete (they are content the teacher would lose) unless
     * {@code withContents}: then, after a second, explicit yes in the menu („Șterge cu tot conținutul”), its tests go
     * first (with their grades, still refused while a student is writing one), then its exercises, chapters and books.
     * All or nothing, in one transaction. Enrollments never block - they only say who attends the class, so they go
     * with it. Homework for the class is removed by the database (ON DELETE CASCADE). The EN theory is not the class's.
     */
    @Transactional
    public void delete(Long id, boolean withContents) {
        delete(id, withContents, false);
    }

    /**
     * {@code stopOpenAttempts}: the teacher was told students are writing one of the class's tests right now and said
     * to go on - those unfinished attempts go with the tests instead of refusing the delete.
     */
    @Transactional
    public void delete(Long id, boolean withContents, boolean stopOpenAttempts) {
        SchoolClass schoolClass = get(id);
        long books = repository.countBooks(id);
        long quizzes = repository.countQuizzes(id);
        if ((books > 0 || quizzes > 0) && !withContents) {
            List<String> blockers = new ArrayList<>();
            List<String> fixes = new ArrayList<>();
            if (books > 0) {
                blockers.add(RoCount.of(books, "carte", "cărți"));
                fixes.add("Șterge întâi cărțile.");
            }
            if (quizzes > 0) {
                blockers.add(RoCount.of(quizzes, "test destinat ei", "teste destinate ei"));
                fixes.add("Testele le ștergi sau le muți la „Toți elevii” din pagina Teste.");
            }
            throw new ClassHasContentsException("Clasa „" + schoolClass.getName() + "” nu poate fi ștearsă: are "
                    + String.join(" și ", blockers) + ". " + String.join(" ", fixes), books, quizzes);
        }
        List<String> along = new ArrayList<>();
        if (quizzes > 0) {
            repository.findQuizIds(id).forEach(quizId -> classTests.remove(quizId, stopOpenAttempts));
            along.add(RoCount.of(quizzes, "test", "teste"));
        }
        if (books > 0) {
            repository.deleteExercises(id);
            repository.deleteChapters(id);
            repository.deleteBooks(id);
            along.add(0, RoCount.of(books, "carte", "cărți"));
        }
        repository.deleteEnrollments(id);
        repository.deleteById(id);
        AuditEvent deleted = AuditEvent.of(AuditAction.CLASS_DELETED, id, schoolClass.getName());
        auditLog.record(along.isEmpty() ? deleted : deleted.details("cu " + String.join(" și ", along)));
    }
}
