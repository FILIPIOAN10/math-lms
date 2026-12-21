package ro.mathlms.messaging;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The cases of folding a paper's conversations before it is deleted that the delete-with-results test does not reach:
 * no general conversation yet, the newest message date kept, a parent's conversations per child kept apart, other
 * papers left alone, nothing to do. The component is called directly, before the attempts would go.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class AttemptConversationsIntegrationTest {

    @Autowired private AttemptConversations conversations;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private JdbcTemplate jdbc;

    private User prof;
    private User ana;
    private User radu;
    private User mama;
    private QuizItem item;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        prof = userRepository.save(new User("conv-prof-" + n + "@scoala.ro", "Prof", Role.TEACHER));
        ana = userRepository.save(new User("conv-ana-" + n + "@scoala.ro", "Ana", Role.STUDENT));
        radu = userRepository.save(new User("conv-radu-" + n + "@scoala.ro", "Radu", Role.STUDENT));
        mama = userRepository.save(new User("conv-mama-" + n + "@scoala.ro", "Mama", Role.PARENT));
        Quiz quiz = new Quiz("Conv " + n, null);
        quiz.ownedBy(prof.getId());
        quiz = quizRepository.save(quiz);
        item = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Problema", 5, null));
    }

    private Long paper(User student) {
        QuizAttempt attempt = new QuizAttempt(item.getQuiz(), student, Instant.now(), AttemptMode.TEST);
        attempt.submit();
        return attemptRepository.save(attempt).getId();
    }

    private Long conversation(User other, User student, Long attemptId, Instant last, String message) {
        Long id = jdbc.queryForObject("INSERT INTO conversations (teacher_id, other_id, student_id, attempt_id, item_id, "
                        + "last_message_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id", Long.class, prof.getId(), other.getId(),
                student == null ? null : student.getId(), attemptId, attemptId == null ? null : item.getId(),
                Timestamp.from(last));
        jdbc.update("INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)", id, other.getId(), message);
        return id;
    }

    private Map<String, Object> row(Long id) {
        return jdbc.queryForMap("SELECT attempt_id, item_id, last_message_at FROM conversations WHERE id = ?", id);
    }

    private List<String> messagesOf(Long id) {
        return jdbc.queryForList("SELECT body FROM messages WHERE conversation_id = ? ORDER BY id", String.class, id);
    }

    @Test
    void withoutAGeneralConversationThePapersOneBecomesIt() {
        Long attempt = paper(ana);
        Long id = conversation(ana, null, attempt, Instant.now(), "De ce?");

        conversations.keepWithoutAttempts(List.of(attempt));

        assertThat(row(id).get("attempt_id")).isNull();
        assertThat(row(id).get("item_id")).isNull();
        assertThat(messagesOf(id)).containsExactly("De ce?");
    }

    @Test
    void theGeneralConversationKeepsTheNewestMessageDate() {
        Instant old = Instant.now().minus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MILLIS);
        Instant recent = Instant.now().minus(1, ChronoUnit.HOURS).truncatedTo(ChronoUnit.MILLIS);
        Long general = conversation(ana, null, null, old, "Bună ziua");
        Long attempt = paper(ana);
        conversation(ana, null, attempt, recent, "La 1?");

        conversations.keepWithoutAttempts(List.of(attempt));

        assertThat(((Timestamp) row(general).get("last_message_at")).toInstant()).isEqualTo(recent);
        assertThat(messagesOf(general)).containsExactly("Bună ziua", "La 1?");
    }

    @Test
    void aParentsConversationsAboutTwoChildrenStayApart() {
        Long aboutAna = conversation(mama, ana, null, Instant.now(), "Despre Ana");
        Long raduPaper = paper(radu);
        Long aboutRaduPaper = conversation(mama, radu, raduPaper, Instant.now(), "Despre lucrarea lui Radu");

        conversations.keepWithoutAttempts(List.of(raduPaper));

        assertThat(messagesOf(aboutAna)).containsExactly("Despre Ana"); // not folded into Ana's
        assertThat(row(aboutRaduPaper).get("attempt_id")).isNull();      // Radu's became general
        assertThat(messagesOf(aboutRaduPaper)).containsExactly("Despre lucrarea lui Radu");
    }

    @Test
    void anotherPapersConversationIsLeftAloneAndAnEmptyListDoesNothing() {
        Long deleted = paper(ana);
        Long kept = paper(radu);
        Long keptConversation = conversation(radu, null, kept, Instant.now(), "Și eu am o întrebare");

        conversations.keepWithoutAttempts(List.of());
        conversations.keepWithoutAttempts(List.of(deleted));

        assertThat(row(keptConversation).get("attempt_id")).isEqualTo(kept);
    }
}
