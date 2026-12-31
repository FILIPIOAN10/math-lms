package ro.mathlms.live;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.live.LiveDtos.ExitTicketRequest;
import ro.mathlms.live.LiveDtos.StartedDto;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** „Bilet de ieșire”: which questions it takes, that it never repeats one, and that its test shows up nowhere. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "app.live.tick-initial-delay-ms=3600000")
class ExitTicketServiceTest {

    @Autowired private ExitTicketService service;
    @Autowired private LiveSessionService live;
    @Autowired private QuizAdminService quizAdmin;
    @Autowired private QuizRepository quizzes;
    @Autowired private QuizItemRepository items;
    @Autowired private QuizOptionRepository options;
    @Autowired private EnChapterRepository chapters;
    @Autowired private SchoolClassRepository classes;
    @Autowired private EnrollmentRepository enrollments;
    @Autowired private UserRepository users;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User prof;
    private SchoolClass schoolClass;
    private EnChapter chapter;
    private EnChapter section;
    private Quiz bank;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = account("prof", Role.TEACHER);
        schoolClass = classOf(prof, "8B ");
        enrollments.save(new Enrollment(account("ana", Role.STUDENT), schoolClass));
        String code = "Z" + stamp.substring(stamp.length() - 7);
        chapter = chapters.save(new EnChapter(code, "Procente", EnArea.ALGEBRA, 900, null));
        section = new EnChapter(code + "S", "Scumpiri", EnArea.ALGEBRA, 901, null);
        section.placeIn(chapter.getId(), null);
        section = chapters.save(section);
        bank = quiz("Banca ", null);
        signIn(prof);
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
        jdbc.update("update quiz_items set en_chapter_id = null where en_chapter_id in (?, ?)", chapter.getId(), section.getId());
        chapters.delete(section);
        chapters.delete(chapter);
    }

    private User account(String who, Role role) {
        User user = User.registerLocal(who + ".bilet." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return users.save(user);
    }

    private static void signIn(User account) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(account.getEmail(),
                "n/a", List.of(new SimpleGrantedAuthority("ROLE_" + account.getRole()), new SimpleGrantedAuthority("STATUS_ACTIVE"))));
    }

    private SchoolClass classOf(User teacher, String name) {
        SchoolClass created = new SchoolClass(name + stamp, null);
        created.assignTeacher(teacher.getId());
        return classes.save(created);
    }

    private Quiz quiz(String title, SchoolClass forClass) {
        Quiz quiz = new Quiz(title + System.nanoTime(), null);
        quiz.ownedBy(prof.getId());
        quiz.assignToClass(forClass);
        return quizzes.save(quiz);
    }

    private void choice(Quiz quiz, String statement, EnChapter on, boolean answered) {
        QuizItem item = new QuizItem(quiz, (int) items.countByQuizId(quiz.getId()), QuizItemType.SINGLE_CHOICE, statement, 5, null);
        item.pointToEnChapter(on);
        item.placeInSection("SUBIECTUL I");
        item = items.save(item);
        options.save(new QuizOption(item, 0, "10", answered));
        options.save(new QuizOption(item, 1, "20", false));
    }

    private StartedDto ticket() {
        return service.start(new ExitTicketRequest(schoolClass.getId(), chapter.getId(), 60));
    }

    private Quiz quizOf(StartedDto started) {
        return quizzes.findById(jdbc.queryForObject("select quiz_id from live_sessions where id = ?", Long.class,
                started.sessionId())).orElseThrow();
    }

    private Set<String> statementsOf(StartedDto started) {
        return items.findByQuizIdOrderByPosition(quizOf(started).getId()).stream().map(QuizItem::getStatement)
                .collect(java.util.stream.Collectors.toSet());
    }

    @Test
    void takesThreeQuestionsOfTheChapterAndItsSectionsAndStartsThemLive() {
        choice(bank, "Cât este 10% din 100?", chapter, true);
        choice(bank, "Cât este 20% din 50?", section, true);
        choice(bank, "O grilă fără răspuns", chapter, false);
        choice(bank, "Din alt capitol", null, true);
        QuizItem number = new QuizItem(bank, 9, QuizItemType.NUMERIC, "Cât este 50% din 8?", 5, null);
        number.expectNumber("4");
        number.pointToEnChapter(chapter);
        items.save(number);
        QuizItem open = new QuizItem(bank, 10, QuizItemType.OPEN, "O problemă întreagă", 10, null);
        open.pointToEnChapter(chapter);
        items.save(open);

        StartedDto started = ticket();

        Quiz quiz = quizOf(started);
        assertThat(quiz.getTitle()).startsWith("Bilet de ieșire · " + chapter.getCode() + " Procente · ");
        assertThat(statementsOf(started)).containsExactlyInAnyOrder("Cât este 10% din 100?", "Cât este 20% din 50?", "Cât este 50% din 8?");
        assertThat(items.findByQuizIdOrderByPosition(quiz.getId())).allSatisfy(copy -> {
            assertThat(copy.getSection()).isNull();
            assertThat(copy.getEnChapter().getId()).isIn(chapter.getId(), section.getId());
        });
        assertThat(live.teacherState(started.sessionId()).total()).isEqualTo(3);
        LiveDtos.ReportDto report = live.end(started.sessionId());
        assertThat(report.exitTicket()).isTrue();
        assertThat(report.classId()).isEqualTo(schoolClass.getId());

        // nowhere among the teacher's tests, nor in the bank the next one is made from
        assertThat(quiz.getStatus()).isEqualTo(QuizStatus.DRAFT);
        assertThat(quizAdmin.listQuizzesIn(Set.of(quiz.getId(), bank.getId()))).extracting(Quiz::getId).containsExactly(bank.getId());
        assertThat(quizzes.findIdsByTeacherId(prof.getId())).containsExactly(bank.getId());
    }

    @Test
    void aQuestionTheClassHasHadDoesNotComeBackNotEvenAsACopy() {
        for (int i = 1; i <= 3; i++) {
            choice(bank, "Întrebarea " + i, chapter, true);
        }
        Quiz given = quiz("Dat ", schoolClass);
        choice(given, "Întrebarea 1", chapter, true);
        given.publish();
        quizzes.save(given);

        assertThatThrownBy(this::ticket).isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("sunt doar 2");

        choice(bank, "Întrebarea 4", chapter, true);
        assertThat(statementsOf(ticket())).containsExactlyInAnyOrder("Întrebarea 2", "Întrebarea 3", "Întrebarea 4");
        // the ticket itself was had: nothing is left for a second one, and the refused one leaves no test behind
        long before = quizzes.count();
        assertThatThrownBy(this::ticket).isInstanceOf(ResponseStatusException.class).hasMessageContaining("nu e niciuna");
        assertThat(quizzes.count()).isEqualTo(before);
    }

    @Test
    void whatIsKeptForTheClassesNextTestIsTakenOnlyWhenThereIsNothingElse() {
        Quiz next = quiz("Lucrarea de joi ", schoolClass);
        choice(next, "Pentru joi", chapter, true);
        for (int i = 1; i <= 3; i++) {
            choice(bank, "Liberă " + i, chapter, true);
        }
        assertThat(statementsOf(ticket())).containsExactlyInAnyOrder("Liberă 1", "Liberă 2", "Liberă 3");
    }

    /** Nobody linked these and there is no „SUBIECTUL I" above them: their words alone put them on the chapter. */
    @Test
    void aQuestionLinkedOnlyByItsWordsCounts() {
        EnChapter primes = chapters.findByCode("A5").orElseThrow();
        for (String statement : List.of("Care număr nu este prim?", "Care dintre numere este prim?", "Un număr prim este:")) {
            QuizItem item = items.save(new QuizItem(bank, (int) items.countByQuizId(bank.getId()),
                    QuizItemType.SINGLE_CHOICE, statement, 5, null));
            options.save(new QuizOption(item, 0, "10", true));
            options.save(new QuizOption(item, 1, "20", false));
        }
        assertThat(statementsOf(service.start(new ExitTicketRequest(schoolClass.getId(), primes.getId(), 60)))).hasSize(3)
                .contains("Care număr nu este prim?");
    }

    @Test
    void anotherTeachersClassOrQuestionsAreOutOfReach() {
        for (int i = 1; i <= 3; i++) {
            choice(bank, "A mea " + i, chapter, true);
        }
        User other = account("alt", Role.TEACHER);
        SchoolClass theirs = classOf(other, "8C ");
        assertThatThrownBy(() -> service.start(new ExitTicketRequest(theirs.getId(), chapter.getId(), null)))
                .isInstanceOf(RuntimeException.class);
        signIn(other);
        assertThatThrownBy(() -> service.start(new ExitTicketRequest(theirs.getId(), chapter.getId(), null)))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("nu e niciuna");
    }
}
