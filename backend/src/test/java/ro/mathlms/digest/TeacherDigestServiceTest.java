package ro.mathlms.digest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentRepository;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.UnsubscribeLinks;
import ro.mathlms.content.Book;
import ro.mathlms.content.BookRepository;
import ro.mathlms.content.Chapter;
import ro.mathlms.content.ChapterRepository;
import ro.mathlms.content.ClassArchiveService;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.digest.TeacherDigestDto.ClassWeek;
import ro.mathlms.digest.TeacherDigestDto.StudentRef;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.MasteryService;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The teacher's Monday summary on real Postgres: per class what waits, who had homework due and handed in none of it, the
 * weakest chapter; kept once, rung only when there is something to do, and never naming a student who is gone.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class TeacherDigestServiceTest {

    private static final LocalDate WEEK = LocalDate.of(2026, 11, 23); // a Monday

    @Autowired private MockMvc mockMvc;
    @Autowired private TeacherDigestService service;
    @Autowired private WeeklyDigestService students;
    @Autowired private UserRepository users;
    @Autowired private SchoolClassRepository classes;
    @Autowired private EnrollmentRepository enrollments;
    @Autowired private BookRepository books;
    @Autowired private ChapterRepository chapters;
    @Autowired private QuizRepository quizzes;
    @Autowired private QuizItemRepository items;
    @Autowired private QuizOptionRepository options;
    @Autowired private QuizAttemptRepository attempts;
    @Autowired private ItemResponseRepository responses;
    @Autowired private AssignmentRepository assignmentRepository;
    @Autowired private AssignmentService assignments;
    @Autowired private MasteryService mastery;
    @Autowired private EnMasteryService enMastery;
    @Autowired private EnChapterRepository enChapters;
    @Autowired private NotificationService notifications;
    @Autowired private OutboxEventPublisher outbox;
    @Autowired private OutboxPayloadCodec codec;
    @Autowired private UnsubscribeLinks unsubscribeLinks;
    @Autowired private ClassArchiveService archive;
    @Autowired private ObjectMapper json;
    @Autowired private NamedParameterJdbcTemplate namedJdbc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    private String stamp;
    private User prof;
    private User ana;
    private User ion;
    private SchoolClass clasa;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = account("prof", Role.TEACHER);
        ana = account("ana", Role.STUDENT);
        ion = account("ion", Role.STUDENT);
        clasa = taughtBy(prof, "Clasa " + stamp);
        enrollments.save(new Enrollment(ana, clasa));
        enrollments.save(new Enrollment(ion, clasa));
    }

    private User account(String name, Role role) {
        User user = User.registerLocal(name + "." + stamp + "@scoala.ro", "Nume " + name, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return users.save(user);
    }

    private SchoolClass taughtBy(User teacher, String name) {
        SchoolClass schoolClass = new SchoolClass(name, null);
        schoolClass.assignTeacher(teacher.getId());
        return classes.save(schoolClass);
    }

    private static Instant at(LocalDate day, int hour) {
        return day.atTime(LocalTime.of(hour, 0)).atZone(WeeklyDigestBuilder.ZONE).toInstant();
    }

    private Quiz homework(String title, Instant due) {
        Quiz quiz = new Quiz(title + " " + stamp, null);
        quiz.assignToClass(clasa);
        quiz.ownedBy(prof.getId());
        quiz.publish();
        quiz = quizzes.save(quiz);
        items.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă.", 4, null));
        assignmentRepository.save(new Assignment(quiz, clasa, due, at(WEEK.minusDays(7), 8)));
        return quiz;
    }

    private void handIn(Quiz quiz, User student) {
        QuizAttempt attempt = new QuizAttempt(quiz, student, at(WEEK, 9), AttemptMode.TEST);
        attempt.submit();
        attempts.save(attempt);
    }

    /** Three questions on the chapter; the student gets `right` of them. */
    private void answered(Chapter chapter, User student, int right) {
        answered(chapter.getTitle(), item -> item.tagChapter(chapter), student, right);
    }

    private void answered(String title, Consumer<QuizItem> onChapter, User student, int right) {
        tx.executeWithoutResult(s -> {
            Quiz quiz = new Quiz(title + " " + stamp, null);
            quiz.assignToClass(clasa);
            quiz.publish();
            Quiz saved = quizzes.save(quiz);
            QuizAttempt attempt = attempts.save(new QuizAttempt(saved, student, at(WEEK, 9), AttemptMode.TEST));
            for (int i = 0; i < 3; i++) {
                QuizItem item = new QuizItem(saved, i, QuizItemType.SINGLE_CHOICE, "Î" + i, 2, null);
                onChapter.accept(item);
                item = items.save(item);
                QuizOption yes = options.save(new QuizOption(item, 0, "da", true));
                QuizOption no = options.save(new QuizOption(item, 1, "nu", false));
                ItemResponse response = new ItemResponse(attempt, item);
                response.answerSingleChoice(i < right ? yes : no);
                response.gradeAuto(i < right, i < right ? 2 : 0);
                responses.save(response);
            }
            attempt.submit();
            attempt.markGraded(right * 2);
            attempts.save(attempt);
        });
    }

    private ClassWeek onlyClass() {
        return service.of(prof.getId(), WEEK).orElseThrow().classes().getFirst();
    }

    private int bells() {
        return jdbc.queryForObject("select count(*) from notifications where user_id = ? and type = 'WEEKLY_DIGEST'",
                Integer.class, prof.getId());
    }

    @Test
    void theWeekSaysWhatWaitsAndWhoHandedInNothingAndIsKeptOnce() {
        Quiz first = homework("Tema 1", at(WEEK.plusDays(2), 20));
        homework("Tema 2", at(WEEK.plusDays(6), 23)); // Sunday night still counts
        homework("Alta", at(WEEK.plusDays(7), 8)); // next week's
        handIn(first, ana); // one of two is enough not to be on the list

        assertThat(service.publish(prof, WEEK)).isTrue();
        assertThat(service.publish(prof, WEEK)).as("a second run").isFalse();

        assertThat(onlyClass().toGrade()).isEqualTo(1);
        assertThat(onlyClass().noHomework()).extracting(StudentRef::studentId).containsExactly(ion.getId());
        assertThat(bells()).isEqualTo(1);
        assertThat(jdbc.queryForObject("select body from notifications where user_id = ? and type = 'WEEKLY_DIGEST'",
                String.class, prof.getId())).isEqualTo("1 lucrare așteaptă corectare, 1 elev fără nicio temă predată.");
    }

    @Test
    void anExcusedStudentAndOneWithALaterDeadlineAreNotOnTheList() {
        Quiz tema = homework("Tema", at(WEEK.plusDays(2), 20));
        Long id = assignmentRepository.findAdminListByClassIdsFetched(java.util.List.of(clasa.getId())).getFirst().getId();
        assertThat(tema.getId()).isNotNull();
        jdbc.update("insert into assignment_overrides (assignment_id, student_id, excused, created_at) values (?, ?, true, now())", id, ana.getId());
        jdbc.update("insert into assignment_overrides (assignment_id, student_id, due_at, excused, created_at) values (?, ?, ?, false, now())",
                id, ion.getId(), java.sql.Timestamp.from(at(WEEK.plusDays(9), 20)));

        assertThat(service.publish(prof, WEEK)).isTrue();
        assertThat(onlyClass().noHomework()).isEmpty();

        // the week their own deadline falls in, when the class's has passed
        assertThat(service.publish(prof, WEEK.plusWeeks(1))).isTrue();
        assertThat(service.of(prof.getId(), WEEK.plusWeeks(1)).orElseThrow().classes().getFirst().noHomework())
                .extracting(StudentRef::studentId).containsExactly(ion.getId());
    }

    @Test
    void theWeakestChapterIsTheOneWithTheLowestLevelInTheClass() {
        Book book = books.save(new Book(clasa, "Algebra " + stamp, null));
        Chapter fractii = chapters.save(new Chapter(book, "Fracții", null));
        Chapter ecuatii = chapters.save(new Chapter(book, "Ecuații", null));
        chapters.save(new Chapter(book, "Geometrie", null)); // nobody answered anything: not the weakest
        answered(fractii, ana, 3);
        answered(ecuatii, ana, 1);
        answered(ecuatii, ion, 2);

        assertThat(service.publish(prof, WEEK)).isTrue();
        assertThat(onlyClass().weakest()).isEqualTo(new TeacherDigestDto.WeakChapter("Ecuații", 50));
        assertThat(bells()).as("nothing to do: shown at home, nobody is rung").isZero();
    }

    @Test
    void aClassWithoutBooksHasItsWeakestChapterFromTheEnChapters() {
        List<EnChapter> en = enChapters.findAllByOrderByPositionAscIdAsc();
        EnChapter good = en.get(0);
        EnChapter weak = en.get(1);
        answered("Bun", item -> item.pointToEnChapter(good), ana, 3);
        answered("Slab", item -> item.pointToEnChapter(weak), ana, 1);
        answered("Slab 2", item -> item.pointToEnChapter(weak), ion, 2);

        assertThat(service.publish(prof, WEEK)).isTrue();
        assertThat(onlyClass().weakest()).isEqualTo(new TeacherDigestDto.WeakChapter(weak.getTitle(), 50));
    }

    @Test
    void aTeacherWithoutAClassOfThisYearGetsNone() {
        assertThat(service.publish(account("nou", Role.TEACHER), WEEK)).isFalse();
        archive.archive(clasa.getId());
        assertThat(service.publish(prof, WEEK)).isFalse();
    }

    @Test
    void aStudentWhoLeftOrWhoseAccountIsGoneIsNotNamedAnyMore() {
        homework("Tema", at(WEEK.plusDays(2), 20));
        assertThat(service.publish(prof, WEEK)).isTrue();
        assertThat(onlyClass().noHomework()).hasSize(2);
        assertThat(jdbc.queryForObject("select data::text from teacher_digests where teacher_id = ?", String.class,
                prof.getId())).doesNotContain("Nume");

        jdbc.update("delete from enrollments where student_id = ?", ana.getId());
        jdbc.update("update users set erased = true where id = ?", ion.getId());
        assertThat(onlyClass().noHomework()).isEmpty();
    }

    @Test
    void theEmailGoesOnlyToATeacherWhoWantsItAndHasOnlyNumbers() {
        homework("Tema", at(WEEK.plusDays(2), 20));
        TeacherDigestService withEmails = new TeacherDigestService(namedJdbc, users, classes, enrollments,
                assignmentRepository, assignments, mastery, enMastery, notifications, outbox, json, Clock.systemUTC(), true);
        assertThat((Boolean) tx.execute(s -> withEmails.publish(prof, WEEK))).isTrue();
        String queued = "select count(*) from outbox_event where event_type = 'TEACHER_DIGEST_EMAIL' and payload like ?";
        assertThat(jdbc.queryForObject(queued, Integer.class, "%\"teacherId\":" + prof.getId() + ",%")).isEqualTo(1);

        EmailService email = mock(EmailService.class);
        TeacherDigestEmailHandler handler = new TeacherDigestEmailHandler(codec, service, users, email, unsubscribeLinks);
        String payload = codec.serialize(new TeacherDigestPayload(prof.getId(), WEEK));
        handler.handle(payload);
        org.mockito.ArgumentCaptor<String> lines = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(email).sendWeeklyDigest(eq(prof.getEmail()), contains("23 - 29 noiembrie"), lines.capture(), eq("/"), any());
        assertThat(lines.getValue()).contains(clasa.getName(), "2 elevi fără nicio temă predată").doesNotContain("Nume");

        prof = users.findById(prof.getId()).orElseThrow();
        prof.setWeeklyDigestEnabled(false);
        users.save(prof);
        handler.handle(payload);
        verifyNoMoreInteractions(email);

        LocalDate next = WEEK.plusDays(7);
        homework("Tema 2", at(next.plusDays(2), 20));
        assertThat((Boolean) tx.execute(s -> withEmails.publish(prof, next))).as("still kept for the home page").isTrue();
        assertThat(jdbc.queryForObject(queued, Integer.class, "%\"teacherId\":" + prof.getId() + ",%")).isEqualTo(1);
    }

    private static RequestPostProcessor as(User who) {
        return user(who.getEmail()).authorities(() -> "ROLE_" + who.getRole().name(), () -> "STATUS_ACTIVE");
    }

    @Test
    void theHomePageReadsLastWeeksAndOnlyTheTeachersOwn() throws Exception {
        mockMvc.perform(get("/api/admin/digest/latest").with(as(prof))).andExpect(status().isNoContent());
        service.publish(prof, students.lastWeekStart().minusWeeks(1));
        mockMvc.perform(get("/api/admin/digest/latest").with(as(prof))).andExpect(status().isNoContent()); // an older one

        service.publish(prof, students.lastWeekStart());
        mockMvc.perform(get("/api/admin/digest/latest").with(as(prof))).andExpect(status().isOk())
                .andExpect(jsonPath("$.classes[0].className").value(clasa.getName()));
        mockMvc.perform(get("/api/admin/digest/latest").with(as(account("alt", Role.TEACHER))))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/admin/digest/latest").with(as(ana))).andExpect(status().isForbidden());
    }
}
