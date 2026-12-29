package ro.mathlms.consent;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.consent.ConsentDtos.AskParentRequest;
import ro.mathlms.consent.ConsentDtos.ConfirmConsentsRequest;
import ro.mathlms.consent.ConsentDtos.PaperConsentRequest;
import ro.mathlms.consent.ConsentDtos.StudentConsentDto;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;
import java.util.Set;

/** The agreements of a teacher's own students (an ADMIN: of everybody), on "Elevi și părinți". */
@RestController
@RequestMapping("/api/admin/consents")
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class AdminConsentController {

    private final ConsentService service;
    private final TeacherScope scope;

    public AdminConsentController(ConsentService service, TeacherScope scope) {
        this.service = service;
        this.scope = scope;
    }

    @GetMapping
    public List<StudentConsentDto> list() {
        return service.list(scope.restricted() ? scope.myStudentIds() : null);
    }

    @PostMapping("/paper")
    public ResponseEntity<Void> recordPaper(@Valid @RequestBody PaperConsentRequest request) {
        request.studentIds().forEach(scope::requireStudent);
        service.recordPaper(Set.copyOf(request.studentIds()), request.ai(), scope.currentUserId());
        return ResponseEntity.noContent().build();
    }

    /** The answers waiting for a teacher: who gave them is who should have. */
    @PostMapping("/confirm")
    public ResponseEntity<Void> confirm(@Valid @RequestBody ConfirmConsentsRequest request) {
        request.answers().forEach(answer -> scope.requireStudent(answer.studentId()));
        service.confirm(request.answers());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{studentId}/request")
    public ResponseEntity<Void> askParent(@PathVariable Long studentId, @Valid @RequestBody AskParentRequest request) {
        scope.requireStudent(studentId);
        service.askParentOf(studentId, request.parentEmail());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{studentId}/withdraw")
    public ResponseEntity<Void> withdraw(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        service.withdrawFor(studentId, scope.currentUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{studentId}/ask-again")
    public ResponseEntity<Void> askAgain(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        service.askAgain(studentId);
        return ResponseEntity.noContent().build();
    }
}
