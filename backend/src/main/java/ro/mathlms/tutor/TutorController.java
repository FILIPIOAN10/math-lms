package ro.mathlms.tutor;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.quiz.QuizItemService;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.tutor.TutorHintService.TutorHintsDto;
import ro.mathlms.tutor.TutorHintService.TutorSettingsDto;

import java.util.List;

/**
 * The tutor in the question editor: whether it is switched on, and its hint proposals for one question (a POST because
 * it calls the model and costs). The browser never reaches the tutor service itself - only through here, after the
 * same ownership check as editing the question.
 */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class TutorController {

    private final TutorHintService service;
    private final StudentTutorService studentTutor;
    private final MistakeDraftService mistakeDrafts;
    private final QuizItemService itemService;
    private final TeacherScope scope;

    public TutorController(TutorHintService service, StudentTutorService studentTutor, MistakeDraftService mistakeDrafts,
                           QuizItemService itemService, TeacherScope scope) {
        this.service = service;
        this.studentTutor = studentTutor;
        this.mistakeDrafts = mistakeDrafts;
        this.itemService = itemService;
        this.scope = scope;
    }

    @GetMapping("/api/admin/tutor/settings")
    public TutorSettingsDto settings() {
        return service.settings();
    }

    @PostMapping("/api/admin/quiz-items/{itemId}/tutor-hints")
    public TutorHintsDto suggest(@PathVariable Long itemId) {
        scope.requireQuizItem(itemId);
        return service.suggest(itemId);
    }

    /** „De ce am greșit?": a draft, from the lessons, of why a wrong option is wrong; nothing is saved here. */
    @PostMapping("/api/admin/quiz-options/{optionId}/mistake-from-lessons")
    public MistakeDraftService.MistakeDraftDto draftMistake(@PathVariable Long optionId) {
        scope.requireQuizItem(itemService.itemIdOfOption(optionId));
        return mistakeDrafts.draft(optionId);
    }

    /** What the students' AI box could not answer from the lessons (last 30 days, no names): what the class does not know. */
    @GetMapping("/api/admin/classes/{classId}/tutor-questions")
    public List<StudentTutorService.UnansweredDto> unanswered(@PathVariable Long classId) {
        scope.requireClass(classId);
        return studentTutor.unanswered(classId);
    }

    @ExceptionHandler(TutorException.class)
    public ResponseEntity<String> unavailable(TutorException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(ex.getMessage());
    }
}
