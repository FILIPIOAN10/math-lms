package ro.mathlms.content;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;
import java.util.Set;
import ro.mathlms.teaching.TeacherScope;

/**
 * School classes. Reads live under {@code /api/classes} (any active account); writes
 * under {@code /api/admin/classes} (ADMIN — enforced by the URL rule in SecurityConfig
 * and the method {@code @PreAuthorize}).
 */
@RestController
public class SchoolClassController {

    private final SchoolClassService service;
    private final ContentAccess access;
    private final EnrollmentService enrollmentService;
    private final TeacherScope scope;

    public SchoolClassController(SchoolClassService service, ContentAccess access,
                                 EnrollmentService enrollmentService, TeacherScope scope) {
        this.service = service;
        this.access = access;
        this.enrollmentService = enrollmentService;
        this.scope = scope;
    }

    /**
     * This year's classes (not the archive): every one for admins; a student gets the classes they are enrolled in, a
     * parent the classes their children attend.
     */
    @GetMapping("/api/classes")
    public List<SchoolClassDto> list(Authentication authentication) {
        List<SchoolClass> classes;
        if (access.isStudent(authentication)) {
            classes = enrollmentService.myClasses(authentication.getName());
        } else if (access.isParent(authentication)) {
            classes = enrollmentService.classesOfMyChildren(authentication.getName());
        } else if (!access.isStaff(authentication)) {
            classes = List.of(); // a PRINCIPAL reads their school's classes in numbers, at /api/principal/classes
        } else {
            Long me = scope.currentUserId();
            classes = scope.keepOwnedClasses(service.list(), SchoolClass::getId).stream() // a TEACHER: their own only
                    .filter(c -> !c.isDemo() || Objects.equals(c.getTeacherId(), me)).toList();
        }
        return classes.stream().map(SchoolClassDto::from).toList();
    }

    /** Staff: students, tests and mean grade per class, for the class cards (a TEACHER gets their own classes). */
    @GetMapping("/api/admin/classes/summary")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<ClassSummaryDto> summaries() {
        List<ClassSummaryDto> mine = scope.keepOwnedClasses(service.summaries(), ClassSummaryDto::classId);
        if (!scope.restricted()) {
            return mine; // an ADMIN manages every class
        }
        Set<Long> managed = scope.managedClassIds();
        return mine.stream().map(row -> managed.contains(row.classId()) ? row : row.onlyGraded()).toList();
    }

    @GetMapping("/api/classes/{id}")
    public SchoolClassDto get(@PathVariable Long id, Authentication authentication) {
        access.checkClass(id, authentication);
        return SchoolClassDto.from(service.get(id));
    }

    @PostMapping("/api/admin/classes")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<SchoolClassDto> create(@Valid @RequestBody SchoolClassRequest request) {
        SchoolClass created = service.create(request.name(), request.description());
        return ResponseEntity.status(HttpStatus.CREATED).body(SchoolClassDto.from(created));
    }

    @PutMapping("/api/admin/classes/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public SchoolClassDto update(@PathVariable Long id, @Valid @RequestBody SchoolClassRequest request) {
        scope.requireFullClass(id); // a class in the archive too: its name says which year it was
        return SchoolClassDto.from(service.update(id, request.name(), request.description()));
    }

    /** ADMIN only: gives the class to another teacher (who then sees it, its students and its homework). */
    @PutMapping("/api/admin/classes/{id}/teacher")
    @PreAuthorize("hasRole('ADMIN')")
    public SchoolClassDto assignTeacher(@PathVariable Long id, @Valid @RequestBody AssignTeacherRequest request) {
        return SchoolClassDto.from(service.assignTeacher(id, request.teacherId()));
    }

    public record AssignTeacherRequest(@jakarta.validation.constraints.NotNull Long teacherId) {
    }

    /** On a refused delete of a class with contents: how many books / tests of its own would go withContents. */
    public static final String BOOKS_HEADER = "X-Class-Books";
    public static final String QUIZZES_HEADER = "X-Class-Quizzes";

    @DeleteMapping("/api/admin/classes/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Void> delete(@PathVariable Long id,
                                       @RequestParam(defaultValue = "false") boolean withContents,
                                       @RequestParam(defaultValue = "false") boolean stopOpenAttempts) {
        scope.requireFullClass(id); // a class in the archive too
        if (service.get(id).isDemo()) {
            throw new ContentInUseException("Clasa de probă se șterge cu tot cu elevii ei, de pe pagina clasei.");
        }
        service.delete(id, withContents, stopOpenAttempts);
        return ResponseEntity.noContent().build();
    }
}
