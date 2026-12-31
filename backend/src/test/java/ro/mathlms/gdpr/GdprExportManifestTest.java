package ro.mathlms.gdpr;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.consent.AnsweredBy;
import ro.mathlms.consent.StudentConsent;
import ro.mathlms.consent.StudentConsentRepository;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.dailyproblem.DailyProblemLog;
import ro.mathlms.digest.WeeklyDigestDto;
import ro.mathlms.digest.WeeklyDigestService;
import ro.mathlms.feedback.Feedback;
import ro.mathlms.feedback.FeedbackRepository;
import ro.mathlms.formulas.FormulaDtos;
import ro.mathlms.formulas.FormulaSheetService;
import ro.mathlms.gamification.BadgeService;
import ro.mathlms.gamification.DailyGoalService;
import ro.mathlms.gamification.GamificationDtos;
import ro.mathlms.gamification.MentalMathRecords;
import ro.mathlms.messaging.Conversation;
import ro.mathlms.messaging.ConversationRepository;
import ro.mathlms.messaging.Message;
import ro.mathlms.messaging.MessageRepository;
import ro.mathlms.mistakes.MistakeDtos.SelfGrade;
import ro.mathlms.mistakes.MistakeNotebookService;
import ro.mathlms.notification.NotificationDtos;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.push.NotificationPreference;
import ro.mathlms.push.NotificationPreferenceRepository;
import ro.mathlms.push.PushSubscription;
import ro.mathlms.push.PushSubscriptionRepository;
import ro.mathlms.quiz.Confidence;
import ro.mathlms.quiz.ExplanationRequests;
import ro.mathlms.quiz.ItemFlags;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.reports.ProgressReportService;
import ro.mathlms.review.ChapterPracticeLog;
import ro.mathlms.review.ReviewAnswer;
import ro.mathlms.review.ReviewAnswerRepository;
import ro.mathlms.storage.FileService;
import ro.mathlms.storage.StorageProperties;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.tutor.StudentTutorService;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The whole manifest.json, with every section filled, against the copy in src/test/resources/gdpr: the export is what a
 * person is owed by law, so a change in its shape (a section, a field, their order) has to be a deliberate one.
 */
class GdprExportManifestTest {

    private static final Instant WHEN = Instant.parse("2026-12-01T10:00:00Z");
    private static final LocalDate DAY = LocalDate.of(2026, 12, 1);

    private final UserRepository users = mock(UserRepository.class);
    private final StudentConsentRepository consents = mock(StudentConsentRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);
    private final ItemResponseRepository responses = mock(ItemResponseRepository.class);
    private final ReviewAnswerRepository reviews = mock(ReviewAnswerRepository.class);
    private final FileService files = mock(FileService.class);
    private final StudentTutorService tutor = mock(StudentTutorService.class);
    private final ExplanationRequests explanations = mock(ExplanationRequests.class);
    private final ItemFlags flags = mock(ItemFlags.class);
    private final QuizItemPartRepository parts = mock(QuizItemPartRepository.class);
    private final EnGoalService goals = mock(EnGoalService.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final BadgeService badges = mock(BadgeService.class);
    private final DailyGoalService dailyGoals = mock(DailyGoalService.class);
    private final MentalMathRecords mentalMath = mock(MentalMathRecords.class);
    private final WeeklyDigestService digests = mock(WeeklyDigestService.class);
    private final PushSubscriptionRepository devices = mock(PushSubscriptionRepository.class);
    private final NotificationPreferenceRepository preferences = mock(NotificationPreferenceRepository.class);
    private final ConversationRepository conversations = mock(ConversationRepository.class);
    private final MessageRepository messages = mock(MessageRepository.class);
    private final FormulaSheetService formulas = mock(FormulaSheetService.class);
    private final MistakeNotebookService mistakes = mock(MistakeNotebookService.class);
    private final ChapterPracticeLog practice = mock(ChapterPracticeLog.class);
    private final DailyProblemLog dailyProblems = mock(DailyProblemLog.class);
    private final ProgressReportService reports = mock(ProgressReportService.class);
    private final FeedbackRepository feedback = mock(FeedbackRepository.class);

    private final GdprExportService service = new GdprExportService(users, files,
            JsonMapper.builderWithJackson2Defaults().build(), // as the app: spring.jackson.use-jackson2-defaults
            ExportSections.over(users, consents, enrollments, attempts, responses, reviews, tutor, explanations, flags, parts, goals,
                    notifications, badges, dailyGoals, mentalMath, digests, devices, preferences, conversations, messages, formulas,
                    mistakes, practice, dailyProblems, reports, feedback,
                    new StorageProperties("uploads/quiz-photos", null, null, "uploads/messages", "uploads/teacher-audio")));

    @Test
    void theManifestKeepsItsShape() throws Exception {
        everySectionHasSomething();

        Map<String, byte[]> zip = new java.util.LinkedHashMap<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(service.exportZip("elev@scoala.ro")))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                zip.put(entry.getName(), in.readAllBytes());
            }
        }

        assertThat(new ArrayList<>(zip.keySet()))
                .containsExactly("manifest.json", "photos/photo.jpg", "messages/poza.jpg");
        String manifest = new String(zip.get("manifest.json"), StandardCharsets.UTF_8).replace("\r\n", "\n")
                .replaceFirst("\"exportedAt\" : \"[^\"]+\"", "\"exportedAt\" : \"<now>\"");
        Files.writeString(Path.of("target", "export-manifest.json"), manifest); // to copy over a deliberate change
        try (InputStream kept = getClass().getResourceAsStream("/gdpr/export-manifest.json")) {
            assertThat(kept).as("src/test/resources/gdpr/export-manifest.json").isNotNull();
            assertThat(manifest).isEqualTo(new String(kept.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n"));
        }
    }

    private void everySectionHasSomething() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        student.linkParent(withId(new User("parinte@scoala.ro", "Parinte Pop", Role.PARENT), 2L));
        student.linkGoogle("google-1");
        student.verifyEmail();
        student.approve(Role.STUDENT);
        student.changeConsent(ConsentState.GIVEN, true);
        StudentConsent agreement = new StudentConsent(1L);
        agreement.ask("parinte@scoala.ro", true, "COD", WHEN);
        agreement.answer(AnsweredBy.PARENT_ACCOUNT, "Parinte Pop", "2026-12-23", 2L, WHEN.plusSeconds(3600));
        when(consents.findById(1L)).thenReturn(Optional.of(agreement));
        when(consents.findByRecordedByAndAnsweredBy(1L, AnsweredBy.PARENT_ACCOUNT)).thenReturn(List.of(agreement));
        when(users.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(users.findById(1L)).thenReturn(Optional.of(student));

        when(enrollments.findByStudentId(1L))
                .thenReturn(List.of(new Enrollment(student, new SchoolClass("Clasa a 9-a", null))));

        Quiz quiz = withId(new Quiz("Simulare EN", null), 10L);
        QuizItem choice = withId(new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "Cât e $2+2$?", 5, null), 100L);
        QuizOption four = withId(new QuizOption(choice, 0, "4", true), 1000L);
        QuizItem open = withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "Rezolvă.", 30, null), 101L);
        QuizAttempt attempt = withId(new QuizAttempt(quiz, student), 50L);
        attempt.submit();
        attempt.commentOverall("Lucrare bună.");
        ReflectionTestUtils.setField(attempt, "startedAt", WHEN);
        ReflectionTestUtils.setField(attempt, "submittedAt", WHEN.plusSeconds(600));
        ItemResponse first = new ItemResponse(attempt, choice);
        first.answerSingleChoice(four, UUID.randomUUID(), 1L, Confidence.SURE);
        first.gradeAuto(true, 5);
        ItemResponse second = new ItemResponse(attempt, open);
        second.addPhoto("photo.jpg", WHEN);
        second.gradeManual(20, "Raționament corect.");
        QuizItemPart a = withId(new QuizItemPart(open, 0, "Arată că.", 2, null), 201L);
        QuizItemPart b = withId(new QuizItemPart(open, 1, "Calculează.", 3, null), 202L);
        b.expectResult("1/2");
        second.answerParts(List.of(a, b), Map.of(202L, "0,5"), null, null);
        when(parts.findByItemIdOrderByPosition(101L)).thenReturn(List.of(a, b));
        when(attempts.findByStudentIdOrderByStartedAtDesc(1L)).thenReturn(List.of(attempt));
        when(responses.findByAttemptId(50L)).thenReturn(List.of(first, second));
        when(files.loadImage(eq("uploads/quiz-photos"), eq("photo.jpg")))
                .thenReturn(new ByteArrayResource("IMG".getBytes()));

        when(reviews.findByStudentIdIn(List.of(1L)))
                .thenReturn(List.of(new ReviewAnswer(student, choice, four, true, WHEN, Confidence.THINK)));
        when(tutor.questionsOf(1L))
                .thenReturn(List.of(new StudentTutorService.UnansweredDto(3L, "Ce e un logaritm?", WHEN)));
        when(flags.ofStudent(1L)).thenReturn(List.of(new ItemFlags.OwnFlag("Cât e 3+3?", ItemFlags.Reason.WRONG_KEY,
                "E 6, nu 7.", WHEN)));
        when(explanations.ofStudent(1L)).thenReturn(List.of(new ExplanationRequests.OwnRequest("Cât e 3+3?", "7", WHEN)));
        when(goals.goal(1L)).thenReturn(Optional.of(new EnGoalService.Goal(9.25, 7.4, DAY)));
        when(goals.history(1L)).thenReturn(List.of(new EnGoalService.Snapshot(DAY, 7.4, 6.9, 7.9)));
        when(goals.stepsOf(1L)).thenReturn(List.of(new EnGoalService.StepDone("A3", "MINI_TEST", WHEN)));
        when(practice.of(1L)).thenReturn(List.of(new ChapterPracticeLog.Kept("A3", true, WHEN)));
        when(notifications.allOf(1L)).thenReturn(List.of(new NotificationDtos.NotificationDto(7L, NotificationType.RESULT_READY,
                "Nota e gata", "Ai primit 8 p din 10.", "/quizzes/attempts/50/result", WHEN, null)));
        when(badges.badges(1L))
                .thenReturn(List.of(new GamificationDtos.BadgeDto("FIRST_TEST", "Primul test", "Teză", WHEN, true)));
        when(dailyGoals.today(1L)).thenReturn(new GamificationDtos.DailyGoalDto("QUESTIONS", 10, 3, false));
        when(mentalMath.of(1L)).thenReturn(List.of(new MentalMathRecords.RecordDto(MentalMathRecords.Level.FRACTIONS, 12, DAY)));
        when(digests.all(1L)).thenReturn(List.of(new WeeklyDigestDto(DAY, DAY.plusDays(6), "Elev Pop", 12, 30, 3, 2,
                List.of(), List.of(), 1, 4, false)));
        when(devices.findAllByUserId(1L)).thenReturn(List.of(
                new PushSubscription(1L, "https://push.example/e", "p256dh-key", "auth-key", "Firefox", WHEN)));
        when(preferences.findAllByUserId(1L))
                .thenReturn(List.of(new NotificationPreference(1L, NotificationType.RESULT_READY, false)));

        Conversation conversation = withId(new Conversation(2L, 1L, 1L, 50L, 101L, "Întrebare", WHEN), 40L);
        Message sent = withId(new Message(40L, 1L, "uite", WHEN), 9L);
        sent.setImages(new String[] {"poza.jpg"});
        Message removed = withId(new Message(40L, 2L, "șters de mine", WHEN), 10L);
        ReflectionTestUtils.setField(removed, "deletedAt", WHEN.plusSeconds(60));
        when(conversations.findAllByParticipantOrSubjectStudent(1L)).thenReturn(List.of(conversation));
        when(messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(40L)))
                .thenReturn(List.of(sent, removed));
        when(files.loadImage(eq("uploads/messages"), eq("poza.jpg")))
                .thenReturn(new ByteArrayResource("PIC".getBytes()));

        when(formulas.export(1L)).thenReturn(List.of(new FormulaDtos.EntryDto(1L, 2L, "aria", 3L, "G1", "Arii",
                "Aria pătratului", "A = l^2", "de repetat", 0, 2, DAY, false)));
        when(mistakes.export(1L)).thenReturn(List.of(new MistakeNotebookService.ExportEntry(
                7L, 100L, "TEST", 50L, WHEN, WHEN, 2, DAY, null, "Am uitat semnul minus.")));
        when(dailyProblems.of(1L)).thenReturn(List.of(
                new DailyProblemLog.Given(5L, 1L, null, 77L, 3L, false, WHEN, SelfGrade.PARTIAL, WHEN.plusSeconds(900),
                        "Aflați aria."),
                new DailyProblemLog.Given(6L, 1L, 101L, null, 3L, true, WHEN, null, null, "Rezolvă.")));
        when(reports.storedFor(1L)).thenReturn(List.of(new ProgressReportService.StoredReport("IX A", DAY, DAY.plusDays(30),
                "Progres bun.", WHEN, WHEN, JsonMapper.builder().build().readTree("{\"average\":8.5}"))));
        Feedback wrote = mock(Feedback.class);
        when(wrote.getMessage()).thenReturn("Nu merge poza.");
        when(wrote.getPage()).thenReturn("/quizzes");
        when(wrote.getUserAgent()).thenReturn("Firefox");
        when(wrote.getCreatedAt()).thenReturn(WHEN);
        when(feedback.findByUserIdOrderById(1L)).thenReturn(List.of(wrote));
    }

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }
}
