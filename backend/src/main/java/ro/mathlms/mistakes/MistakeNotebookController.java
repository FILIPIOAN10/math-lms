package ro.mathlms.mistakes;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.mistakes.MistakeDtos.NoteRequest;
import ro.mathlms.mistakes.MistakeDtos.NotebookDto;
import ro.mathlms.mistakes.MistakeDtos.RetryAnswerRequest;
import ro.mathlms.mistakes.MistakeDtos.RetryQuestionDto;
import ro.mathlms.mistakes.MistakeDtos.RetryResultDto;
import ro.mathlms.mistakes.MistakeDtos.SummaryDto;
import ro.mathlms.parent.ParentService;
import ro.mathlms.teaching.TeacherScope;

/** Caietul de greșeli (6.1): the student's own, the parent's summary, the teacher's view of one student. */
@RestController
public class MistakeNotebookController {

    private final MistakeNotebookService service;
    private final ParentService parentService;
    private final TeacherScope scope;

    public MistakeNotebookController(MistakeNotebookService service, ParentService parentService, TeacherScope scope) {
        this.service = service;
        this.parentService = parentService;
        this.scope = scope;
    }

    @GetMapping("/api/student/mistakes")
    @PreAuthorize("hasRole('STUDENT')")
    public NotebookDto notebook(@RequestParam(required = false, defaultValue = "open") String status,
                                @RequestParam(required = false) String chapter, Authentication auth) {
        return service.notebook(auth.getName(), status, chapter);
    }

    @PostMapping("/api/student/mistakes/{id}/retry")
    @PreAuthorize("hasRole('STUDENT')")
    public RetryQuestionDto retry(@PathVariable Long id, Authentication auth) {
        return service.retry(auth.getName(), id);
    }

    @PostMapping("/api/student/mistakes/{id}/answer")
    @PreAuthorize("hasRole('STUDENT')")
    public RetryResultDto answer(@PathVariable Long id, @RequestBody RetryAnswerRequest request, Authentication auth) {
        return service.answer(auth.getName(), id, request);
    }

    @PutMapping("/api/student/mistakes/{id}/note")
    @PreAuthorize("hasRole('STUDENT')")
    public void note(@PathVariable Long id, @RequestBody NoteRequest request, Authentication auth) {
        service.note(auth.getName(), id, request.note());
    }

    /** Counts per chapter, never the answers; another parent's child is the parent API's uniform 403. */
    @GetMapping("/api/parent/children/{studentId}/mistakes/summary")
    @PreAuthorize("hasRole('PARENT')")
    public SummaryDto parentSummary(@PathVariable Long studentId, Authentication auth) {
        return service.summary(parentService.ownChild(auth.getName(), studentId).getId());
    }

    @GetMapping("/api/admin/students/{studentId}/mistakes")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public NotebookDto forTeacher(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        return service.notebookForTeacher(studentId);
    }
}
