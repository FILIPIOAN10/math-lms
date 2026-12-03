package ro.mathlms.quiz;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.quiz.QuestionBankService.BankPage;
import ro.mathlms.quiz.QuestionBankService.Difficulty;
import ro.mathlms.quiz.QuestionBankService.Filter;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;

/** 4.2 "Banca de întrebări": search the teacher's questions, copy the picked ones into a test, set a difficulty. */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class QuestionBankController {

    public record ImportRequest(@NotEmpty @Size(max = 100) List<Long> itemIds) {
    }

    public record ImportResult(int added) {
    }

    public record DifficultyRequest(String difficulty) {
    }

    private final QuestionBankService bank;
    private final QuizAdminService quizzes;
    private final TeacherScope scope;

    public QuestionBankController(QuestionBankService bank, QuizAdminService quizzes, TeacherScope scope) {
        this.bank = bank;
        this.quizzes = quizzes;
        this.scope = scope;
    }

    @GetMapping("/api/admin/question-bank")
    public BankPage search(@RequestParam(required = false) String q,
                           @RequestParam(required = false) Long enChapter,
                           @RequestParam(required = false) QuizItemType type,
                           @RequestParam(required = false) String difficulty,
                           @RequestParam(required = false) Integer maxSuccess,
                           @RequestParam(defaultValue = "false") boolean unused,
                           @RequestParam(defaultValue = "0") int page) {
        return bank.search(new Filter(q, enChapter, type, difficulty(difficulty), maxSuccess, unused, page));
    }

    /** Copies of the picked questions at the end of the test; every one must be the teacher's own. */
    @PostMapping("/api/admin/quizzes/{quizId}/items/import")
    public ImportResult importItems(@PathVariable Long quizId, @Valid @RequestBody ImportRequest request) {
        scope.requireQuiz(quizId);
        request.itemIds().forEach(scope::requireQuizItem);
        return new ImportResult(quizzes.importItems(quizId, request.itemIds()));
    }

    @PutMapping("/api/admin/quiz-items/{itemId}/difficulty")
    public ResponseEntity<Void> difficulty(@PathVariable Long itemId, @RequestBody DifficultyRequest request) {
        scope.requireQuizItem(itemId);
        bank.overrideDifficulty(itemId, difficulty(request.difficulty()));
        return ResponseEntity.noContent().build();
    }

    private static Difficulty difficulty(String value) {
        try {
            return QuestionBankService.parse(value);
        } catch (IllegalArgumentException e) {
            throw new InvalidQuizException("Dificultate necunoscută: " + value);
        }
    }
}
