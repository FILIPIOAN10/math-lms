package ro.mathlms.paper;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.paper.PaperDtos.CreatePrintRequest;
import ro.mathlms.paper.PaperDtos.PaperAttemptDto;
import ro.mathlms.paper.PaperDtos.PrintCreatedDto;
import ro.mathlms.paper.PaperDtos.PrintDto;
import ro.mathlms.paper.PaperDtos.ScanRequest;
import ro.mathlms.paper.PaperDtos.VariantDto;
import ro.mathlms.quiz.AnswerRequest;
import ro.mathlms.quiz.StudentQuizDtos.AnswerFeedbackDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultDto;
import ro.mathlms.quiz.StudentQuizDtos.PhotosDto;
import ro.mathlms.teaching.TeacherScope;

/**
 * 7.3: printing a test (the teacher, only their own test and class — every miss a 404 through {@link TeacherScope})
 * and the QR code on the sheet (a student of the printing's class).
 */
@RestController
public class PaperController {

    private final PaperService service;
    private final TeacherScope scope;

    public PaperController(PaperService service, TeacherScope scope) {
        this.service = service;
        this.scope = scope;
    }

    @PostMapping("/api/admin/quizzes/{quizId}/prints")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<PrintCreatedDto> create(@PathVariable Long quizId, @Valid @RequestBody CreatePrintRequest request) {
        scope.requireQuiz(quizId);
        scope.requireClass(request.classId());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.create(quizId, request.classId(), request.variants(), scope.currentUserId()));
    }

    @GetMapping("/api/admin/prints/{printId}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public PrintDto print(@PathVariable Long printId) {
        scope.requireQuiz(service.quizOf(printId));
        requirePrintClass(printId);
        return service.print(printId);
    }

    @GetMapping("/api/admin/prints/{printId}/variant/{letter}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public VariantDto variant(@PathVariable Long printId, @PathVariable String letter) {
        scope.requireQuiz(service.quizOf(printId));
        requirePrintClass(printId);
        return service.variant(printId, letter);
    }

    @PostMapping("/api/admin/prints/{printId}/scan")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public PaperAttemptDto scan(@PathVariable Long printId, @Valid @RequestBody ScanRequest request) {
        scope.requireQuiz(service.quizOf(printId));
        requirePrintClass(printId);
        return service.scanFor(printId, request.studentId(), request.letter());
    }

    @GetMapping("/api/admin/prints/attempts/{attemptId}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public PaperAttemptDto attempt(@PathVariable Long attemptId) {
        service.quizOfPaperAttempt(attemptId); // 404 unless it is a paper attempt
        scope.requireAttempt(attemptId);
        return service.attemptForTeacher(attemptId);
    }

    @PostMapping("/api/admin/prints/attempts/{attemptId}/photo")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public PhotosDto photo(@PathVariable Long attemptId, @RequestParam("file") MultipartFile file) {
        service.quizOfPaperAttempt(attemptId); // 404 unless it is a paper attempt
        scope.requireAttempt(attemptId);
        return service.uploadAsTeacher(attemptId, file);
    }

    @PutMapping("/api/admin/prints/attempts/{attemptId}/responses/{itemId}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<AnswerFeedbackDto> choose(@PathVariable Long attemptId, @PathVariable Long itemId,
                                                    @RequestBody AnswerRequest request) {
        service.quizOfPaperAttempt(attemptId); // 404 unless it is a paper attempt
        scope.requireAttempt(attemptId);
        return service.chooseAsTeacher(attemptId, itemId, request.optionId())
                .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/api/admin/prints/attempts/{attemptId}/submit")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public AttemptResultDto submit(@PathVariable Long attemptId) {
        service.quizOfPaperAttempt(attemptId); // 404 unless it is a paper attempt
        scope.requireAttempt(attemptId);
        return service.submitAsTeacher(attemptId);
    }

    /** The QR code: opens (or reopens) the signed-in student's attempt for this sheet. */
    @GetMapping("/api/paper/{token}/{letter}")
    @PreAuthorize("hasRole('STUDENT')")
    public PaperAttemptDto open(@PathVariable String token, @PathVariable String letter, Authentication auth) {
        return service.openForStudent(token, letter, auth.getName());
    }

    /** Sharing a test with the school lets colleagues read it, never a class's roster or its scanned papers. */
    private void requirePrintClass(Long printId) {
        Long classId = service.classOf(printId);
        if (classId != null) {
            scope.requireClass(classId);
        } else {
            scope.requireQuizAuthor(service.quizOf(printId));
        }
    }
}
