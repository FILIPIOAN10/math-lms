package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** V137: a question's clip is part of its barem - the student meets it with the solution, never before the answer. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class QuestionVideoIntegrationTest {

    private static final String CLIP = "dQw4w9WgXcQ";

    @Autowired private QuizAttemptService service;
    @Autowired private QuizItemService itemService;
    @Autowired private QuizAdminService adminService;
    @Autowired private QuizRepository quizRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private ObjectMapper json;

    private String ana;
    private Quiz quiz;
    private ItemDto question;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("clip." + stamp + "@scoala.ro", "Ana", Role.STUDENT)).getEmail();
        Quiz q = new Quiz("Clip " + stamp, null);
        q.allowPractice(true);
        q.publish();
        quiz = quizRepository.save(q);
        question = itemService.addItem(quiz.getId(), grila("https://www.youtube.com/watch?v=" + CLIP));
    }

    private static ItemRequest grila(String link) {
        return new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât e $1+1$?", 5, "2",
                List.of(new OptionRequest(0, "2", true), new OptionRequest(1, "3", false)), null, null, null, null, null,
                null, null, link);
    }

    @Test
    void aStudentGetsTheClipOnlyAfterTheAnswer() {
        assertThat(question.videoId()).isEqualTo(CLIP);
        Long wrong = question.options().get(1).id();

        StartedAttemptDto practice = service.startAttempt(quiz.getId(), ana, AttemptMode.PRACTICE);
        assertThat(json.writeValueAsString(practice)).doesNotContain(CLIP);
        assertThat(service.saveResponse(practice.attemptId(), question.id(), wrong, ana).orElseThrow().videoId())
                .isEqualTo(CLIP);

        StartedAttemptDto test = service.startAttempt(quiz.getId(), ana, AttemptMode.TEST);
        assertThat(json.writeValueAsString(test)).doesNotContain(CLIP);
        assertThat(service.saveResponse(test.attemptId(), question.id(), wrong, ana)).isEmpty();
        service.submit(test.attemptId(), ana);
        assertThat(service.getResult(test.attemptId(), ana).items().getFirst().videoId()).isEqualTo(CLIP);
    }

    @Test
    void whileANewAttemptIsOpenTheResultHidesTheClipWithTheKey() {
        Quiz twice = quizRepository.findById(quiz.getId()).orElseThrow();
        twice.allowPractice(false); // a practice gives the key away anyway
        twice.limitAttempts(2);
        quizRepository.save(twice);
        StartedAttemptDto first = service.startAttempt(quiz.getId(), ana, AttemptMode.TEST);
        service.submit(first.attemptId(), ana);
        service.startAttempt(quiz.getId(), ana, AttemptMode.TEST);

        assertThat(service.getResult(first.attemptId(), ana).answerKeyHidden()).isTrue();
        assertThat(json.writeValueAsString(service.getResult(first.attemptId(), ana))).doesNotContain(CLIP);
    }

    @Test
    void theLinkIsCheckedCopiedAndTakenAway() {
        assertThatThrownBy(() -> itemService.updateItem(question.id(), grila("https://evil.ro/watch?v=" + CLIP)))
                .isInstanceOf(InvalidQuizException.class).hasMessageContaining("YouTube");
        assertThat(adminService.getQuizDetail(quiz.getId()).items().getFirst().videoId()).isEqualTo(CLIP);

        Quiz draft = quizRepository.save(new Quiz("Copie " + System.nanoTime(), null));
        assertThat(adminService.copyItemInto(question.id(), draft.getId(), 0).getVideoId()).isEqualTo(CLIP);

        assertThat(itemService.updateItem(question.id(), grila(" ")).videoId()).isNull();
    }
}
