package ro.mathlms.gdpr;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import ro.mathlms.TestcontainersConfiguration;
import org.springframework.data.domain.Limit;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEntryRepository;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.auth.TokenPurpose;
import ro.mathlms.auth.VerificationTokenService;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.invite.InviteLinkDtos.InviteLinkDto;
import ro.mathlms.invite.InviteLinkRepository;
import ro.mathlms.invite.InviteLinkService;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.ResponsePhotoRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.simulation.EnSimulationService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class GdprErasureServiceTest {

    @Autowired private GdprErasureService service;
    @Autowired private UserRepository userRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private SchoolClassRepository schoolClassRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository quizItemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private ResponsePhotoRepository photoRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private VerificationTokenService tokenService;
    @Autowired private InviteLinkService inviteLinkService;
    @Autowired private InviteLinkRepository inviteLinkRepository;
    @Autowired private AuditEntryRepository auditRepository;
    @Autowired private ro.mathlms.studyplan.EnGoalService goalService;
    @Autowired private ro.mathlms.enchapter.EnChapterRepository enChapterRepository;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private ro.mathlms.review.ChapterPracticeLog practiceLog;
    @MockitoBean private EmailService emailService;

    private record Seed(Long userId, Long attemptId, Long responseId) {}

    private Seed seedStudentWithData(String email) {
        User user = new User(email, "Elev Pop", Role.STUDENT);
        user.setPassword(passwordEncoder.encode("parola123"));
        user = userRepository.save(user);

        // @SpringBootTest doesn't roll back between tests, and school_classes.name is unique —
        // so key the class on the email to keep each test's seed independent.
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa " + email, null));
        enrollmentRepository.save(new Enrollment(user, ninth));

        Quiz quiz = quizRepository.save(new Quiz("Simulare EN", null));
        QuizItem open = quizItemRepository.save(
                new QuizItem(quiz, 1, QuizItemType.OPEN, "Rezolvă.", 30, null));
        QuizAttempt attempt = attemptRepository.save(new QuizAttempt(quiz, user));
        attempt.submit();
        attempt.commentOverall("Ana, ai progresat mult.");
        attemptRepository.save(attempt);

        ItemResponse response = new ItemResponse(attempt, open);
        response.addPhoto("rezolvare.jpg", java.time.Instant.EPOCH);
        response.gradeManual(25, "Ana, verifică semnul.");
        response = responseRepository.save(response);

        return new Seed(user.getId(), attempt.getId(), response.getId());
    }

    @Test
    void confirmErasureAnonymisesUserDeletesEnrollmentsAndPhotosButKeepsAttempts() {
        Seed seed = seedStudentWithData("elev@scoala.ro");
        String token = tokenService.generate("elev@scoala.ro", TokenPurpose.ERASE_ACCOUNT);

        service.confirmErasure(token);

        User erased = userRepository.findById(seed.userId()).orElseThrow();
        assertThat(erased.isErased()).isTrue();
        assertThat(erased.getErasedAt()).isNotNull();
        assertThat(erased.getEmail()).startsWith("erased-").endsWith("@erased.invalid");
        assertThat(erased.getPassword()).isNull();
        assertThat(erased.isEmailVerified()).isFalse();
        assertThat(userRepository.findByEmail("elev@scoala.ro")).isEmpty();

        // Personal state gone.
        assertThat(enrollmentRepository.findByStudentId(seed.userId())).isEmpty();
        // Grades kept, but the photos gone (rows and files).
        assertThat(attemptRepository.findById(seed.attemptId())).isPresent();
        assertThat(photoRepository.findImageKeysByStudentId(seed.userId())).isEmpty();
        // Free text about the person may name them: the teacher's comments go too, the points stay.
        assertThat(attemptRepository.findById(seed.attemptId()).orElseThrow().getTeacherComment()).isNull();
        ItemResponse kept = responseRepository.findById(seed.responseId()).orElseThrow();
        assertThat(kept.getTeacherComment()).isNull();
        assertThat(kept.getAwardedPoints()).isEqualTo(25);
    }

    /**
     * V84 + V116 + V121: the account row stays as a tombstone, so nothing cascades - the target, history, pins, the
     * plan's steps done and the practice answers kept for them go explicitly.
     */
    @Test
    void erasingAStudentTakesTheirEnTargetTheirEstimateHistoryTheirPinsAndTheirPlanStepsWithThem() {
        Seed seed = seedStudentWithData("elev-tinta@scoala.ro");
        User student = userRepository.findById(seed.userId()).orElseThrow();
        goalService.setGoal(student.getId(), new java.math.BigDecimal("9.00"),
                new ro.mathlms.mastery.EnPrediction(true, 30, 20, 7.4, 6.9, 7.9, java.util.List.of()));
        var chapter = enChapterRepository.findAllByOrderByPositionAscIdAsc().getFirst();
        goalService.pin(student, chapter, null);
        goalService.markStepDone(student.getId(), chapter.getId(), ro.mathlms.studyplan.StudyPlanGenerator.ItemType.LESSON);
        jdbc.update("""
                insert into chapter_practice_answers (student_id, chapter_id, item_id, correct, answered_at)
                values (?, ?, ?, true, now())""", student.getId(), chapter.getId(),
                responseRepository.findById(seed.responseId()).orElseThrow().getItem().getId());
        assertThat(goalService.history(student.getId())).hasSize(1);
        assertThat(goalService.stepsOf(student.getId())).hasSize(1);
        assertThat(practiceLog.of(student.getId())).hasSize(1);

        service.confirmErasure(tokenService.generate("elev-tinta@scoala.ro", TokenPurpose.ERASE_ACCOUNT));

        assertThat(goalService.goal(student.getId())).isEmpty();
        assertThat(goalService.history(student.getId())).isEmpty();
        assertThat(goalService.pins(student.getId())).isEmpty();
        assertThat(goalService.stepsOf(student.getId())).isEmpty();
        assertThat(practiceLog.of(student.getId())).isEmpty();
    }

    @Test
    void erasingTakesTheBellTheBadgesTheDailyGoalTheDigestsAndTheOfficeHoursNote() {
        Seed seed = seedStudentWithData("elev-urme@scoala.ro");
        Long id = seed.userId();
        User student = userRepository.findById(id).orElseThrow();
        student.setMessagingPreferences(true, true, "Marțea, 14-15, cu doamna Pop");
        userRepository.save(student);
        jdbc.update("insert into notifications (user_id, type, title) values (?, 'GRADED', 'Ai primit nota la Teză')", id);
        jdbc.update("insert into student_badges (student_id, code) values (?, 'FIRST_TEST')", id);
        jdbc.update("insert into daily_goals (student_id, kind, target) values (?, 'QUESTIONS', 10)", id);
        jdbc.update("insert into weekly_digests (student_id, week_start, payload) values (?, current_date, '{}'::jsonb)", id);
        jdbc.update("insert into daily_problems (student_id, item_id, chapter_id, again, given_at)"
                + " select ?, r.item_id, (select min(id) from en_chapters), false, now() from item_responses r where r.id = ?",
                id, seed.responseId());

        service.confirmErasure(tokenService.generate("elev-urme@scoala.ro", TokenPurpose.ERASE_ACCOUNT));

        for (String table : java.util.List.of("notifications where user_id", "student_badges where student_id",
                "daily_goals where student_id", "weekly_digests where student_id", "daily_problems where student_id")) {
            assertThat(jdbc.queryForObject("select count(*) from " + table + " = ?", Integer.class, id))
                    .as(table).isZero();
        }
        assertThat(userRepository.findById(id).orElseThrow().getOfficeHoursNote()).isNull();
    }

    /** What other people's bells say about them: the start of their messages, and their name. */
    @Test
    void erasingAStudentTakesTheirWordsAndTheirNameOutOfTheOthersBells() {
        Long id = seedStudentWithData("elev-clopotel@scoala.ro").userId();
        Long teacher = active("prof-clopotel@scoala.ro", Role.TEACHER).getId();
        Long conversation = jdbc.queryForObject("insert into conversations (teacher_id, other_id, student_id, last_message_at)"
                + " values (?, ?, ?, now()) returning id", Long.class, teacher, id, id);
        String bell = "insert into notifications (user_id, type, title, body, link) values (?, ?, ?, ?, ?)";
        jdbc.update(bell, teacher, "MESSAGE_RECEIVED", "Mesaj nou de la Elev Pop", "Sunt bolnav", "/mesaje/" + conversation);
        jdbc.update(bell, teacher, "SUBMISSION_RECEIVED", "Lucrare predată: Elev Pop", "Elev Pop · Teză", "/admin/grading");
        jdbc.update(bell, teacher, "SUBMISSION_RECEIVED", "Lucrare predată: Elev Popescu", null, "/admin/grading");
        jdbc.update(bell, teacher, "CONSENT", "x".repeat(191) + " Elev Pop", null, null); // 200: too long with the new name

        service.confirmErasure(tokenService.generate("elev-clopotel@scoala.ro", TokenPurpose.ERASE_ACCOUNT));

        assertThat(jdbc.queryForList("select title || coalesce(' / ' || body, '') from notifications"
                + " where user_id = ? and type <> 'CONSENT' order by id", String.class, teacher))
                .containsExactly("Lucrare predată: Utilizator șters / Utilizator șters · Teză",
                        "Lucrare predată: Elev Popescu"); // another student, whose name only starts the same
        assertThat(jdbc.queryForObject("select title from notifications where user_id = ? and type = 'CONSENT'",
                String.class, teacher)).endsWith("x Utilizat").hasSize(200);
    }

    private User active(String email, Role role) {
        User user = User.registerLocal(email, "Nume " + role, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    @Test
    void erasingAParentUnlinksTheChildrenSoTheyCanGetANewParent() {
        User parent = active("parinte-sters@scoala.ro", Role.PARENT);
        User child = active("copil-ramas@scoala.ro", Role.STUDENT);
        child.linkParent(parent);
        userRepository.save(child);

        service.confirmErasure(tokenService.generate("parinte-sters@scoala.ro", TokenPurpose.ERASE_ACCOUNT));

        assertThat(userRepository.findById(child.getId()).orElseThrow().getParent()).isNull();
        assertThat(userRepository.findByParentIdOrderByFullName(parent.getId())).isEmpty();
        // the teacher can hand the child's new parent a link again (refused while the tombstone was linked)
        assertThat(inviteLinkService.createParentInvite(child.getId()).kind()).isNotNull();
    }

    @Test
    void erasingAStudentRevokesTheirUnusedParentLinks() {
        User student = active("elev-cu-link@scoala.ro", Role.STUDENT);
        InviteLinkDto link = inviteLinkService.createParentInvite(student.getId());

        service.confirmErasure(tokenService.generate("elev-cu-link@scoala.ro", TokenPurpose.ERASE_ACCOUNT));

        assertThat(inviteLinkRepository.findById(link.id()).orElseThrow().getRevokedAt()).isNotNull();
    }

    @Test
    void confirmErasureIsIdempotent() {
        seedStudentWithData("bis@scoala.ro");
        // Two valid tokens issued before erasure (tokens are single-use, so we can't replay one).
        String token1 = tokenService.generate("bis@scoala.ro", TokenPurpose.ERASE_ACCOUNT);
        String token2 = tokenService.generate("bis@scoala.ro", TokenPurpose.ERASE_ACCOUNT);

        service.confirmErasure(token1);
        // A second valid token for an already-erased account is a quiet no-op (email no longer resolves).
        service.confirmErasure(token2);
    }

    @Test
    void requestErasureRejectsWrongPassword() {
        seedStudentWithData("wrong@scoala.ro");

        assertThatThrownBy(() -> service.requestErasure("wrong@scoala.ro", "gresita"))
                .isInstanceOf(BadCredentialsException.class);
    }

    @Test
    void requestErasureEmailsConfirmationOnCorrectPassword() {
        seedStudentWithData("ok@scoala.ro");

        service.requestErasure("ok@scoala.ro", "parola123");

        verify(emailService).sendErasureConfirmationEmail(org.mockito.ArgumentMatchers.eq("ok@scoala.ro"),
                org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void aTeacherWhoStillOwnsAClassCannotEraseThemselvesUntilItIsHandedOver() {
        User teacher = active("prof-cu-clasa@scoala.ro", Role.TEACHER);
        teacher.setPassword(passwordEncoder.encode("parola123"));
        userRepository.save(teacher);
        SchoolClass owned = new SchoolClass("Clasa profului " + teacher.getId(), null);
        owned.assignTeacher(teacher.getId());
        owned = schoolClassRepository.save(owned);

        assertThatThrownBy(() -> service.requestErasure("prof-cu-clasa@scoala.ro", "parola123"))
                .isInstanceOf(ErasureNotAllowedException.class);
        org.mockito.Mockito.verify(emailService, org.mockito.Mockito.never())
                .sendErasureConfirmationEmail(org.mockito.ArgumentMatchers.eq("prof-cu-clasa@scoala.ro"), org.mockito.ArgumentMatchers.anyString());

        owned.assignTeacher(null); // an admin gave the class to someone else
        schoolClassRepository.save(owned);
        service.requestErasure("prof-cu-clasa@scoala.ro", "parola123");
        verify(emailService).sendErasureConfirmationEmail(org.mockito.ArgumentMatchers.eq("prof-cu-clasa@scoala.ro"),
                org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void anAdminRemovesAStudentAtOnceTheSameWayAsTheirOwnErasureAndTheJournalSaysSo() {
        Seed seed = seedStudentWithData("scos@scoala.ro");

        service.removeStudent(seed.userId());

        User erased = userRepository.findById(seed.userId()).orElseThrow();
        assertThat(erased.isErased()).isTrue();
        assertThat(userRepository.findByEmail("scos@scoala.ro")).isEmpty();
        assertThat(enrollmentRepository.findByStudentId(seed.userId())).isEmpty();
        assertThat(photoRepository.findImageKeysByStudentId(seed.userId())).isEmpty();
        // The grade stays (class averages and statistics do not change), only without a name.
        assertThat(attemptRepository.findById(seed.attemptId())).isPresent();
        assertThat(auditRepository.findPage(Long.MAX_VALUE, java.util.List.of(AuditAction.STUDENT_REMOVED), false,
                seed.userId(), java.time.Instant.EPOCH, java.time.Instant.parse("3000-01-01T00:00:00Z"), Limit.of(5)))
                .hasSize(1);
        // Nobody was emailed: the admin's click is the decision.
        org.mockito.Mockito.verify(emailService, org.mockito.Mockito.never())
                .sendErasureConfirmationEmail(org.mockito.ArgumentMatchers.eq("scos@scoala.ro"), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void removeStudentRefusesAnyoneWhoIsNotAStudent() {
        User parent = active("parinte-nu-se-scoate@scoala.ro", Role.PARENT);

        assertThatThrownBy(() -> service.removeStudent(parent.getId())).isInstanceOf(UserNotFoundException.class);
        assertThat(userRepository.findById(parent.getId()).orElseThrow().isErased()).isFalse();
    }

    @Test
    void removingAnAlreadyRemovedStudentIsANotFound() {
        User student = active("scos-de-doua-ori@scoala.ro", Role.STUDENT);
        service.removeStudent(student.getId());

        assertThatThrownBy(() -> service.removeStudent(student.getId())).isInstanceOf(UserNotFoundException.class);
    }

    /**
     * Two places keep the student's name as text, so the tombstone alone does not reach them: the simulation tests made
     * for them (and a copy a teacher made of one) and the frozen progress reports their parents were sent.
     */
    @Test
    void erasingAStudentLeavesTheirNameInNoSimulationDescriptionAndNoParentReport() {
        User student = userRepository.save(new User("elev-nume@scoala.ro", "Radu Simulare", Role.STUDENT));
        User namesake = userRepository.save(new User("alt-radu@scoala.ro", "Radu Simulare", Role.STUDENT));
        SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass("Clasa elev-nume", null));
        String named = EnSimulationService.descriptionFor("Radu Simulare");
        Quiz mine = simulation(named, student);
        Quiz theirs = simulation(named, namesake);
        Quiz copy = quizRepository.save(new Quiz("Copie", named));
        parentsReport(student.getId(), schoolClass.getId());
        parentsReport(namesake.getId(), schoolClass.getId());

        service.confirmErasure(tokenService.generate("elev-nume@scoala.ro", TokenPurpose.ERASE_ACCOUNT));

        assertThat(description(mine)).isEqualTo(EnSimulationService.ANONYMOUS_DESCRIPTION);
        assertThat(description(copy)).isEqualTo(EnSimulationService.ANONYMOUS_DESCRIPTION);
        assertThat(description(theirs)).isEqualTo(named); // the namesake is still here, under their own name
        assertThat(reportsOf(student.getId())).isZero();
        assertThat(reportsOf(namesake.getId())).isEqualTo(1);
    }

    private Quiz simulation(String description, User student) {
        Quiz quiz = new Quiz("Simularea 1", description);
        quiz.markSimulation();
        quiz = quizRepository.save(quiz);
        attemptRepository.save(new QuizAttempt(quiz, student));
        return quiz;
    }

    private String description(Quiz quiz) {
        return jdbc.queryForObject("select description from quizzes where id = ?", String.class, quiz.getId());
    }

    private void parentsReport(Long studentId, Long classId) {
        jdbc.update("""
                insert into progress_reports (student_id, school_class_id, period_from, period_to, teacher_comment, data)
                values (?, ?, current_date - 30, current_date, 'Radu a lucrat bine.',
                        cast('{"studentName":"Radu Simulare"}' as jsonb))""", studentId, classId);
    }

    private int reportsOf(Long studentId) {
        return jdbc.queryForObject("select count(*) from progress_reports where student_id = ?", Integer.class, studentId);
    }
}
