package ro.mathlms.gdpr;

import ro.mathlms.storage.StorageProperties;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.content.Enrollment;
import ro.mathlms.consent.StudentConsentRepository;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.storage.FileService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.io.ByteArrayInputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GdprExportServiceTest {

    private final UserRepository userRepository = mock(UserRepository.class);
    private final EnrollmentRepository enrollmentRepository = mock(EnrollmentRepository.class);
    private final QuizAttemptRepository attemptRepository = mock(QuizAttemptRepository.class);
    private final ItemResponseRepository responseRepository = mock(ItemResponseRepository.class);
    private final FileService fileService = mock(FileService.class);
    private final ro.mathlms.quiz.QuizItemPartRepository partRepository = mock(ro.mathlms.quiz.QuizItemPartRepository.class);
    private final ro.mathlms.studyplan.EnGoalService goalService = mock(ro.mathlms.studyplan.EnGoalService.class);
    private final ro.mathlms.notification.NotificationService notifications =
            mock(ro.mathlms.notification.NotificationService.class);
    private final ro.mathlms.messaging.ConversationRepository conversations = mock(ro.mathlms.messaging.ConversationRepository.class);
    private final ro.mathlms.messaging.MessageRepository messages = mock(ro.mathlms.messaging.MessageRepository.class);
    private final ro.mathlms.mistakes.MistakeNotebookService mistakeNotebook =
            mock(ro.mathlms.mistakes.MistakeNotebookService.class);
    private final ro.mathlms.review.ChapterPracticeLog practiceLog = mock(ro.mathlms.review.ChapterPracticeLog.class);
    private final GdprExportService service = new GdprExportService(userRepository, fileService, new ObjectMapper(),
            ExportSections.over(userRepository, mock(StudentConsentRepository.class), enrollmentRepository, attemptRepository, responseRepository,
                    partRepository, goalService, notifications, conversations, messages, mistakeNotebook, practiceLog,
                    new StorageProperties("uploads/quiz-photos", null, null, "uploads/messages", null),
                    mock(ro.mathlms.review.ReviewAnswerRepository.class), mock(ro.mathlms.tutor.StudentTutorService.class),
                    mock(ro.mathlms.quiz.ExplanationRequests.class), mock(ro.mathlms.quiz.ItemFlags.class),
                    mock(ro.mathlms.gamification.BadgeService.class),
                    mock(ro.mathlms.gamification.DailyGoalService.class),
                    mock(ro.mathlms.gamification.MentalMathRecords.class), mock(ro.mathlms.digest.WeeklyDigestService.class),
                    mock(ro.mathlms.push.PushSubscriptionRepository.class),
                    mock(ro.mathlms.push.NotificationPreferenceRepository.class),
                    mock(ro.mathlms.formulas.FormulaSheetService.class),
                    mock(ro.mathlms.dailyproblem.DailyProblemLog.class),
                    mock(ro.mathlms.reports.ProgressReportService.class), mock(ro.mathlms.feedback.FeedbackRepository.class)));

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    @Test
    void exportsProfileEnrollmentsAttemptsAndPhotos() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        SchoolClass ninth = withId(new SchoolClass("Clasa a 9-a", null), 20L);
        Enrollment enrollment = withId(new Enrollment(student, ninth), 30L);

        Quiz quiz = withId(new Quiz("Simulare EN", null), 10L);
        QuizItem grila = withId(new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "Cât e $2+2$?", 5, null), 100L);
        QuizOption four = withId(new QuizOption(grila, 0, "4", true), 1000L);
        QuizItem deschis = withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "Rezolvă.", 30, null), 101L);
        QuizAttempt attempt = withId(new QuizAttempt(quiz, student), 50L);
        attempt.submit();

        ItemResponse r1 = new ItemResponse(attempt, grila);
        r1.answerSingleChoice(four);
        r1.gradeAuto(true, 5);
        ItemResponse r2 = new ItemResponse(attempt, deschis);
        r2.addPhoto("photo.jpg", java.time.Instant.EPOCH);
        r2.gradeManual(20, "Raționament corect.");
        attempt.commentOverall("Lucrare bună.");
        // The final result typed for requirement b) (V72): the student wrote it, so it is theirs to get back.
        ro.mathlms.quiz.QuizItemPart a = withId(new ro.mathlms.quiz.QuizItemPart(deschis, 0, "Arată că.", 2, null), 201L);
        ro.mathlms.quiz.QuizItemPart b = withId(new ro.mathlms.quiz.QuizItemPart(deschis, 1, "Calculează.", 3, null), 202L);
        b.expectResult("1/2");
        r2.answerParts(List.of(a, b), Map.of(202L, "0,5"), null, null);
        when(partRepository.findByItemIdOrderByPosition(101L)).thenReturn(List.of(a, b));

        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(enrollmentRepository.findByStudentId(1L)).thenReturn(List.of(enrollment));
        when(attemptRepository.findByStudentIdOrderByStartedAtDesc(1L)).thenReturn(List.of(attempt));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(r1, r2));
        when(fileService.loadImage(eq("uploads/quiz-photos"), eq("photo.jpg")))
                .thenReturn(new ByteArrayResource("IMG".getBytes()));

        Map<String, byte[]> entries = unzip(service.exportZip("elev@scoala.ro"));

        assertThat(entries).containsKey("manifest.json");
        String manifest = new String(entries.get("manifest.json"));
        assertThat(manifest)
                .contains("elev@scoala.ro")
                .contains("Elev Pop")
                .contains("Clasa a 9-a")
                .contains("Simulare EN")
                .contains("\"4\"")
                // the teacher's comments are about the student too: they go into the archive
                .contains("Raționament corect.")
                .contains("Lucrare bună.")
                .contains("b) 0,5")
                .doesNotContain("1/2"); // the barem's result is the teacher's, not the student's data
        assertThat(entries).containsKey("photos/photo.jpg");
        assertThat(new String(entries.get("photos/photo.jpg"))).isEqualTo("IMG");
    }

    /** The mistake notebook and the notes the student wrote in it are theirs: they go into the archive. */
    @Test
    void exportsTheMistakeNotebookWithTheStudentsNotes() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        java.time.Instant wrong = java.time.Instant.parse("2026-11-20T09:00:00Z");
        when(mistakeNotebook.export(1L)).thenReturn(List.of(new ro.mathlms.mistakes.MistakeNotebookService.ExportEntry(
                7L, 100L, "TEST", 50L, wrong, wrong, 2, java.time.LocalDate.of(2026, 11, 22), null,
                "Am uitat semnul minus.")));

        String manifest = new String(unzip(service.exportZip("elev@scoala.ro")).get("manifest.json"));

        assertThat(manifest)
                .contains("\"mistakeNotebook\"")
                .contains("Am uitat semnul minus.")
                .contains("2026-11-20T09:00:00Z")
                .contains("2026-11-22");
    }

    /** „Ținta la EN" (V84): the target the student picked and their estimate day by day are theirs too. */
    @Test
    void exportsTheEnTargetAndTheEstimateDayByDay() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(goalService.goal(1L)).thenReturn(Optional.of(
                new ro.mathlms.studyplan.EnGoalService.Goal(9.25, 7.4, java.time.LocalDate.of(2026, 11, 28))));
        when(goalService.history(1L)).thenReturn(List.of(
                new ro.mathlms.studyplan.EnGoalService.Snapshot(java.time.LocalDate.of(2026, 11, 28), 7.4, 6.9, 7.9)));

        String manifest = new String(unzip(service.exportZip("elev@scoala.ro")).get("manifest.json"));

        assertThat(manifest)
                .contains("\"enGoal\"").contains("9.25").contains("2026-11-28")
                .contains("\"enEstimateHistory\"").contains("6.9");
    }

    /** The steps of the plan the student did (V116): which chapter, which step, when. */
    @Test
    void exportsTheStepsOfThePlanTheStudentDid() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(goalService.stepsOf(1L)).thenReturn(List.of(new ro.mathlms.studyplan.EnGoalService.StepDone(
                "A3", "MINI_TEST", java.time.Instant.parse("2026-12-08T10:00:00Z"))));

        String manifest = new String(unzip(service.exportZip("elev@scoala.ro")).get("manifest.json"));

        assertThat(manifest)
                .contains("\"studyPlanSteps\"").contains("\"A3\"").contains("MINI_TEST")
                .contains("2026-12-08T10:00:00Z");
    }

    /** The practice page's answers kept for the plan's ticks (V121), while they are kept. */
    @Test
    void exportsThePracticeAnswersKeptForThePlan() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(practiceLog.of(1L)).thenReturn(List.of(new ro.mathlms.review.ChapterPracticeLog.Kept(
                "A3", true, java.time.Instant.parse("2026-12-18T09:00:00Z"))));

        String manifest = new String(unzip(service.exportZip("elev@scoala.ro")).get("manifest.json"));

        assertThat(manifest)
                .contains("\"chapterPracticeAnswers\"").contains("\"A3\"").contains("2026-12-18T09:00:00Z");
    }

    /** The bell's notifications (V86) are the account's too: every one, with when it was read. */
    @Test
    void exportsTheNotifications() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(notifications.allOf(1L)).thenReturn(List.of(new ro.mathlms.notification.NotificationDtos.NotificationDto(
                7L, ro.mathlms.notification.NotificationType.RESULT_READY, "Nota e gata: Teză", "Ai primit 8 p din 10.", "/quizzes/attempts/3/result",
                java.time.Instant.parse("2026-12-01T10:00:00Z"), null)));

        String manifest = new String(unzip(service.exportZip("elev@scoala.ro")).get("manifest.json"));

        assertThat(manifest).contains("\"notifications\"").contains("Nota e gata: Teză").contains("RESULT_READY")
                .contains("2026-12-01T10:00:00Z");
    }

    private static Map<String, byte[]> unzip(byte[] zipBytes) throws Exception {
        Map<String, byte[]> out = new HashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                out.put(entry.getName(), zip.readAllBytes());
                zip.closeEntry();
            }
        }
        return out;
    }

    /** A picture sent in a message is the student's too: read from the message folder (inside the uploads volume). */
    @Test
    void messagePicturesComeFromTheMessageFolder() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        ro.mathlms.messaging.Conversation conversation = withId(new ro.mathlms.messaging.Conversation(
                2L, 1L, 1L, null, null, null, java.time.Instant.EPOCH), 40L);
        ro.mathlms.messaging.Message message = withId(new ro.mathlms.messaging.Message(40L, 1L, "uite", java.time.Instant.EPOCH), 9L);
        message.setImages(new String[] {"poza.jpg"});
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(conversations.findAllByParticipantOrSubjectStudent(1L)).thenReturn(List.of(conversation));
        when(messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(40L))).thenReturn(List.of(message));
        when(fileService.loadImage(eq("uploads/messages"), eq("poza.jpg"))).thenReturn(new ByteArrayResource("PIC".getBytes()));

        Map<String, byte[]> entries = unzip(service.exportZip("elev@scoala.ro"));

        assertThat(entries).containsKey("messages/poza.jpg");
        assertThat(new String(entries.get("messages/poza.jpg"))).isEqualTo("PIC");
    }

    /** A file the storage lost is left out; the rest of the archive still reaches the person. */
    @Test
    void aFileMissingFromTheStorageDoesNotBreakTheArchive() throws Exception {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        when(fileService.loadImage("dir", "lost.jpg")).thenThrow(new java.io.IOException("gone"));
        when(fileService.loadImage("dir", "kept.jpg")).thenReturn(new ByteArrayResource("PIC".getBytes()));
        GdprExportService twoFiles = new GdprExportService(userRepository, fileService, new ObjectMapper(),
                List.of((userId, archive) -> {
                    archive.attach("photos/lost.jpg", "dir", "lost.jpg");
                    archive.attach("photos/kept.jpg", "dir", "kept.jpg");
                }));

        assertThat(unzip(twoFiles.exportZip("elev@scoala.ro")))
                .containsOnlyKeys("manifest.json", "photos/kept.jpg");
    }

    /** Two modules writing the same entry would silently drop one's data from the export. */
    @Test
    void twoSectionsCannotWriteTheSameEntry() {
        User student = withId(new User("elev@scoala.ro", "Elev Pop", Role.STUDENT), 1L);
        when(userRepository.findByEmail("elev@scoala.ro")).thenReturn(Optional.of(student));
        GdprExportService clash = new GdprExportService(userRepository, fileService, new ObjectMapper(),
                List.of((userId, archive) -> archive.put("profile", 1), (userId, archive) -> archive.put("profile", 2)));

        assertThatThrownBy(() -> clash.exportZip("elev@scoala.ro")).hasMessageContaining("profile");
    }
}
