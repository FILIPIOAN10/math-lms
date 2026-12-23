package ro.mathlms;

import jakarta.persistence.EntityManagerFactory;
import org.assertj.core.api.SoftAssertions;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.messaging.Conversation;
import ro.mathlms.messaging.ConversationRepository;
import ro.mathlms.messaging.Message;
import ro.mathlms.messaging.MessageRepository;
import ro.mathlms.messaging.MessagingService;
import ro.mathlms.quiz.AttemptGradingService;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizStatsService;
import ro.mathlms.quiz.QuizStudentsService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.SoftAssertions.assertSoftly;

/**
 * How many queries the busiest pages send, on a class of 20 with 3 tests of 15 questions. A page over its number has
 * started to ask the database once per row (N+1): find the loop, do not raise the number.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class PageQueryCountIntegrationTest {

    private static final int STUDENTS = 20;
    private static final int TESTS = 3;
    private static final int QUESTIONS = 15;
    private static final int PROBLEMS = 5; // the last questions of a test

    @Autowired private EntityManagerFactory entityManagerFactory;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizItemPartRepository partRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private ConversationRepository conversationRepository;
    @Autowired private MessageRepository messageRepository;
    @Autowired private MessagingService messagingService;
    @Autowired private AttemptGradingService gradingService;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private QuizStatsService statsService;
    @Autowired private QuizStudentsService studentsService;
    @Autowired private EnMasteryService enMasteryService;

    private final List<User> students = new ArrayList<>();
    private User teacher;
    private SchoolClass schoolClass;
    private Long paperId;
    private Long testId;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        teacher = userRepository.save(new User("prof" + stamp + "@scoala.ro", "Prof", Role.TEACHER));
        SchoolClass mine = new SchoolClass("8 " + stamp, null);
        mine.assignTeacher(teacher.getId());
        schoolClass = classRepository.save(mine);
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        transaction.executeWithoutResult(status -> {
            for (int i = 0; i < STUDENTS; i++) {
                User student = userRepository.save(new User("elev" + i + "-" + stamp + "@scoala.ro", "Elev " + i, Role.STUDENT));
                students.add(student);
                enrollmentRepository.save(new Enrollment(student, schoolClass));
                Conversation conversation = conversationRepository.save(new Conversation(teacher.getId(), student.getId(),
                        student.getId(), null, null, "Tema", Instant.now()));
                messageRepository.save(new Message(conversation.getId(), teacher.getId(), "Ai văzut nota?", Instant.now()));
            }
        });
        for (int i = 0; i < TESTS; i++) {
            String title = "Test " + i + " " + stamp;
            transaction.executeWithoutResult(status -> gradedTest(title));
        }
    }

    /** A test of the class, taken by everyone: every second grilă wrong, the problems graded on requirements a) and b). */
    private void gradedTest(String title) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(schoolClass);
        quiz.ownedBy(teacher.getId());
        quiz.publish();
        testId = quizRepository.save(quiz).getId();
        List<QuizItem> items = new ArrayList<>();
        List<List<QuizOption>> options = new ArrayList<>();
        for (int i = 0; i < QUESTIONS - PROBLEMS; i++) {
            QuizItem item = itemRepository.save(
                    new QuizItem(quiz, i, QuizItemType.SINGLE_CHOICE, "Întrebarea " + i, 5, null));
            items.add(item);
            options.add(List.of(optionRepository.save(new QuizOption(item, 0, "da", true)),
                    optionRepository.save(new QuizOption(item, 1, "nu", false))));
        }
        List<List<QuizItemPart>> requirements = new ArrayList<>();
        for (int i = items.size(); i < QUESTIONS; i++) {
            QuizItem problem = itemRepository.save(new QuizItem(quiz, i, QuizItemType.OPEN, "Problema " + i, 5, null));
            items.add(problem);
            requirements.add(List.of(partRepository.save(new QuizItemPart(problem, 0, "Aria", 2, null)),
                    partRepository.save(new QuizItemPart(problem, 1, "Volumul", 3, null))));
        }
        for (User student : students) {
            QuizAttempt attempt = attemptRepository.save(new QuizAttempt(quiz, student));
            for (int i = 0; i < QUESTIONS; i++) {
                ItemResponse response = new ItemResponse(attempt, items.get(i));
                if (i < options.size()) {
                    response.answerSingleChoice(options.get(i).get(i % 2));
                    response.gradeAuto(i % 2 == 0, i % 2 == 0 ? 5 : 0);
                } else {
                    List<QuizItemPart> parts = requirements.get(i - options.size());
                    response.gradeParts(parts, Map.of(parts.get(0).getId(), 1, parts.get(1).getId(), 2), null);
                }
                responseRepository.save(response);
            }
            attempt.submit();
            attempt.markGraded(40);
            paperId = attempt.getId();
        }
    }

    @Test
    void theBusiestPagesDoNotAskTheDatabaseOncePerRow() {
        User last = students.getLast();
        assertSoftly(softly -> {
            atMost(softly, 10, "the unread number in the menu", () -> messagingService.unreadCount(teacher.getEmail()));
            // on purpose one per conversation: whether the student is still in the teacher's class
            atMost(softly, STUDENTS + 10, "the message list", () -> messagingService.list(teacher.getEmail(), "all", 0));
            atMost(softly, 25, "a student's result", () -> attemptService.getResult(paperId, last.getEmail()));
            atMost(softly, 20, "a paper opened for grading", () -> gradingService.getAttemptForGrading(paperId));
            atMost(softly, 15, "a test's statistics", () -> statsService.getStats(testId));
            atMost(softly, 15, "a test's statistics per student", () -> studentsService.forQuiz(testId));
            atMost(softly, 25, "a student's EN chapters", () -> enMasteryService.forStudent(last));
            atMost(softly, 35, "a student's weak spots", () -> enMasteryService.weakSpots(last));
            atMost(softly, 50, "the class's EN chapters", () -> enMasteryService.forClass(schoolClass.getId()));
        });
    }

    private void atMost(SoftAssertions softly, int most, String page, Runnable load) {
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long before = statistics.getPrepareStatementCount();
        load.run();
        softly.assertThat(statistics.getPrepareStatementCount() - before).as("queries for " + page).isLessThanOrEqualTo(most);
        statistics.setStatisticsEnabled(false);
    }
}
