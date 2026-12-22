package ro.mathlms.content;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import ro.mathlms.teaching.TeacherScope;

/**
 * Admin management of class enrollments. All routes are under {@code /api/admin/...} (ADMIN):
 * list the roster of a class, enroll a student, and remove an enrollment.
 */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class EnrollmentController {

    private final EnrollmentService service;
    private final TeacherScope scope;

    public EnrollmentController(EnrollmentService service, TeacherScope scope) {
        this.service = service;
        this.scope = scope;
    }

    @GetMapping("/api/admin/classes/{classId}/enrollments")
    public List<EnrollmentDto> roster(@PathVariable Long classId) {
        scope.requireClass(classId);
        return service.roster(classId).stream().map(EnrollmentDto::from).toList();
    }

    /**
     * A TEACHER adds only students they already teach, the ones their picker lists: being in one of their classes is
     * what opens a student's work to them, so any other id would open a stranger's. New students come by the class link.
     */
    @PostMapping("/api/admin/classes/{classId}/enrollments")
    public ResponseEntity<EnrollmentDto> enroll(@PathVariable Long classId,
                                                @Valid @RequestBody EnrollRequest request) {
        scope.requireClass(classId);
        scope.requireStudent(request.studentId());
        Enrollment created = service.enroll(classId, request.studentId());
        return ResponseEntity.status(HttpStatus.CREATED).body(EnrollmentDto.from(created));
    }

    @DeleteMapping("/api/admin/enrollments/{id}")
    public ResponseEntity<Void> unenroll(@PathVariable Long id) {
        scope.requireEnrollment(id);
        service.unenroll(id);
        return ResponseEntity.noContent().build();
    }
}
