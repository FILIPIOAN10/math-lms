package ro.mathlms.gdpr;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.quiz.ExplanationRequests;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.quiz.ResponsePhoto;
import ro.mathlms.review.ReviewAnswerRepository;
import ro.mathlms.storage.FileService;
import ro.mathlms.tutor.StudentTutorService;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import ro.mathlms.push.NotificationPreferenceRepository;
import ro.mathlms.push.PushSubscriptionRepository;
import ro.mathlms.messaging.ConversationRepository;
import ro.mathlms.messaging.MessageRepository;
import ro.mathlms.messaging.Conversation;
import ro.mathlms.messaging.Message;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * GDPR Art. 15 — assembles everything the platform holds about a user and returns it as a ZIP
 * (a {@code manifest.json} plus the uploaded rezolvare photos). Synchronous: the data volume per
 * student is small, so there is no deferred/outbox machinery. Read-only.
 */
@Service
public class GdprExportService {

    private final UserRepository userRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final ReviewAnswerRepository reviewAnswerRepository;
    private final FileService fileService;
    private final ObjectMapper objectMapper;
    private final String quizPhotosDir;
    private final String messageImagesDir;
    private final StudentTutorService studentTutor;
    private final ExplanationRequests explanationRequests;
    private final QuizItemPartRepository partRepository;
    private final EnGoalService goalService;
    private final NotificationService notifications;
    private final ro.mathlms.gamification.BadgeService badges;
    private final ro.mathlms.gamification.DailyGoalService dailyGoals;
    private final ro.mathlms.digest.WeeklyDigestService digests;
    private final PushSubscriptionRepository pushSubscriptions;
    private final NotificationPreferenceRepository pushPreferences;
    private final ConversationRepository conversations;
    private final MessageRepository messages;
    private final ro.mathlms.formulas.FormulaSheetService formulaSheet;
    private final ro.mathlms.mistakes.MistakeNotebookService mistakeNotebook;
    private final ro.mathlms.review.ChapterPracticeLog practiceLog;
    private final ro.mathlms.reports.ProgressReportService progressReports;

    public GdprExportService(UserRepository userRepository, EnrollmentRepository enrollmentRepository,
                             QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                             ReviewAnswerRepository reviewAnswerRepository, FileService fileService, ObjectMapper objectMapper,
                             @Value("${app.storage.quiz-photos-dir}") String quizPhotosDir,
                             @Value("${app.storage.message-images-dir}") String messageImagesDir, StudentTutorService studentTutor,
                             ExplanationRequests explanationRequests, QuizItemPartRepository partRepository,
                             EnGoalService goalService, NotificationService notifications,
                             ro.mathlms.gamification.BadgeService badges,
                             ro.mathlms.gamification.DailyGoalService dailyGoals,
                             ro.mathlms.digest.WeeklyDigestService digests,
                             PushSubscriptionRepository pushSubscriptions,
                             NotificationPreferenceRepository pushPreferences,
                             ConversationRepository conversations,
                             MessageRepository messages,
                             ro.mathlms.formulas.FormulaSheetService formulaSheet,
                             ro.mathlms.mistakes.MistakeNotebookService mistakeNotebook,
                             ro.mathlms.review.ChapterPracticeLog practiceLog,
                             ro.mathlms.reports.ProgressReportService progressReports) {
        this.progressReports = progressReports;
        this.practiceLog = practiceLog;
        this.formulaSheet = formulaSheet;
        this.mistakeNotebook = mistakeNotebook;
        this.notifications = notifications;
        this.badges = badges;
        this.dailyGoals = dailyGoals;
        this.digests = digests;
        this.pushSubscriptions = pushSubscriptions;
        this.pushPreferences = pushPreferences;
        this.conversations = conversations;
        this.messages = messages;
        this.userRepository = userRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.reviewAnswerRepository = reviewAnswerRepository;
        this.fileService = fileService;
        this.objectMapper = objectMapper;
        this.quizPhotosDir = quizPhotosDir;
        this.messageImagesDir = messageImagesDir;
        this.studentTutor = studentTutor;
        this.explanationRequests = explanationRequests;
        this.partRepository = partRepository;
        this.goalService = goalService;
    }

    /** Builds the ZIP archive for the account identified by {@code email}. */
    @Transactional(readOnly = true)
    public byte[] exportZip(String email) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UserNotFoundException("No account for " + email));
        GdprExportData.Archive archive = assemble(user);
        return zip(user, archive);
    }

    private GdprExportData.Archive assemble(User user) {
        GdprExportData.Profile profile = new GdprExportData.Profile(
                user.getEmail(),
                user.getFullName(),
                user.getRole() == null ? null : user.getRole().name(),
                user.getStatus().name(),
                user.isEmailVerified(),
                user.getGoogleId() != null,
                user.getParent() == null ? null : user.getParent().getEmail());

        List<GdprExportData.EnrolledClass> enrollments =
                enrollmentRepository.findByStudentId(user.getId()).stream()
                        .map(Enrollment::getSchoolClass)
                        .map(c -> new GdprExportData.EnrolledClass(c.getName()))
                        .toList();

        List<GdprExportData.Attempt> attempts =
                attemptRepository.findByStudentIdOrderByStartedAtDesc(user.getId()).stream()
                        .map(this::toAttempt)
                        .toList();

        List<GdprExportData.ReviewEntry> reviews = reviewAnswerRepository.findByStudentIdIn(List.of(user.getId())).stream()
                .map(r -> new GdprExportData.ReviewEntry(r.getItem().getStatement(),
                        r.getOption() == null ? null : r.getOption().getText(), r.isCorrect(), r.getAnsweredAt().toString(),
                        r.getConfidence() == null ? null : r.getConfidence().name()))
                .toList();

        List<GdprExportData.TutorQuestion> tutorQuestions = studentTutor.questionsOf(user.getId()).stream()
                .map(q -> new GdprExportData.TutorQuestion(q.question(), q.askedAt().toString()))
                .toList();

        List<GdprExportData.ExplanationRequest> explanationRequests = this.explanationRequests.ofStudent(user.getId()).stream()
                .map(r -> new GdprExportData.ExplanationRequest(r.statement(), r.chosenOption(), r.requestedAt().toString()))
                .toList();

        GdprExportData.EnGoal enGoal = goalService.goal(user.getId())
                .map(g -> new GdprExportData.EnGoal(g.target(), g.baseline(), g.setOn().toString()))
                .orElse(null);
        List<GdprExportData.EnEstimate> estimates = goalService.history(user.getId()).stream()
                .map(e -> new GdprExportData.EnEstimate(e.day().toString(), e.grade(), e.low(), e.high()))
                .toList();
        List<GdprExportData.StudyPlanStep> planSteps = goalService.stepsOf(user.getId()).stream()
                .map(s -> new GdprExportData.StudyPlanStep(s.chapterCode(), s.step(), s.doneAt().toString()))
                .toList();
        List<GdprExportData.ChapterPracticeAnswer> practiceAnswers = practiceLog.of(user.getId()).stream()
                .map(a -> new GdprExportData.ChapterPracticeAnswer(a.chapterCode(), a.correct(), a.answeredAt().toString()))
                .toList();

        List<GdprExportData.Notification> bell = notifications.allOf(user.getId()).stream()
                .map(n -> new GdprExportData.Notification(n.type(), n.title(), n.body(), n.createdAt().toString(),
                        n.readAt() == null ? null : n.readAt().toString()))
                .toList();

        List<GdprExportData.Badge> earned = badges.badges(user.getId()).stream()
                .map(b -> new GdprExportData.Badge(b.code(), b.title(), b.detail(), b.earnedAt().toString()))
                .toList();
        var goal = dailyGoals.today(user.getId());
        GdprExportData.DailyGoal dailyGoal = goal == null ? null : new GdprExportData.DailyGoal(goal.kind(), goal.target());
        List<GdprExportData.WeeklySummary> weeks = digests.all(user.getId()).stream()
                .map(d -> new GdprExportData.WeeklySummary(d.weekStart().toString(), d.questions(), d.minutes(),
                        d.testsHandedIn(), d.homeworkMissed()))
                .toList();

        List<GdprExportData.PushSubscription> devices = pushSubscriptions.findAllByUserId(user.getId()).stream()
                .map(s -> new GdprExportData.PushSubscription(s.getEndpoint(), s.getP256dh(), s.getAuth(), s.getUserAgent(),
                        s.getCreatedAt().toString(), Objects.toString(s.getLastUsedAt(), null)))
                .toList();
        List<GdprExportData.PushPreference> preferences = pushPreferences.findAllByUserId(user.getId()).stream()
                .map(p -> new GdprExportData.PushPreference(p.getType().name(), p.isPushEnabled())).toList();
        List<GdprExportData.Conversation> messagesData = conversations.findAllByParticipantOrSubjectStudent(user.getId()).stream()
                .map(this::toConversation)
                .toList();

        return new GdprExportData.Archive(Instant.now().toString(), profile, enrollments, attempts, reviews, tutorQuestions,
                explanationRequests, enGoal, estimates, planSteps, practiceAnswers, bell, earned, dailyGoal, weeks, devices, preferences,
                user.getQuietFrom().toString(), user.getQuietTo().toString(), messagesData,
                formulaSheet.export(user.getId()).stream()
                        .map(e -> new GdprExportData.FormulaEntry(e.chapterCode(), e.name(), e.latex(), e.note(), e.own(),
                                e.box(), e.dueOn() == null ? null : e.dueOn().toString()))
                        .toList(),
                mistakeNotebook.export(user.getId()).stream()
                        .map(e -> new GdprExportData.MistakeEntry(e.id(), e.itemId(), e.source(), e.firstAttemptId(),
                                e.firstWrongAt().toString(), e.lastWrongAt().toString(), e.correctStreak(),
                                Objects.toString(e.lastCorrectOn(), null), Objects.toString(e.learnedAt(), null),
                                e.studentNote()))
                        .toList(),
                progressReports.storedFor(user.getId()).stream()
                        .map(r -> new GdprExportData.ProgressReport(r.className(), r.from().toString(), r.to().toString(),
                                r.teacherComment(), Objects.toString(r.sharedAt(), null), r.report()))
                        .toList());
    }

    private GdprExportData.Conversation toConversation(Conversation conversation) {
        List<GdprExportData.MessageEntry> entries = messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(conversation.getId()))
                .stream().map(this::toMessage).toList();
        return new GdprExportData.Conversation(conversation.getId(), conversation.getTeacherId(), conversation.getOtherId(),
                conversation.getStudentId(), conversation.getAttemptId(), conversation.getItemId(), conversation.getSubject(),
                conversation.getCreatedAt().toString(), Objects.toString(conversation.getResolvedAt(), null), entries);
    }

    private GdprExportData.MessageEntry toMessage(Message message) {
        boolean deleted = message.getDeletedAt() != null;
        List<String> imageFiles = deleted ? List.of() : java.util.Arrays.asList(message.getImages());
        return new GdprExportData.MessageEntry(message.getId(), message.getSenderId(), deleted ? "Mesaj șters" : message.getBody(),
                imageFiles, message.getCreatedAt().toString(), Objects.toString(message.getDeletedAt(), null));
    }

    private GdprExportData.Attempt toAttempt(QuizAttempt attempt) {
        List<GdprExportData.ResponseEntry> responses =
                responseRepository.findByAttemptId(attempt.getId()).stream()
                        .map(this::toResponse)
                        .toList();
        return new GdprExportData.Attempt(
                attempt.getQuiz().getTitle(),
                attempt.getStatus().name(),
                attempt.getScore(),
                attempt.getStartedAt().toString(),
                Objects.toString(attempt.getSubmittedAt(), null),
                responses,
                attempt.getTeacherComment());
    }

    private GdprExportData.ResponseEntry toResponse(ItemResponse response) {
        return new GdprExportData.ResponseEntry(
                response.getItem().getPosition(),
                response.getItem().getType().name(),
                response.getItem().getStatement(),
                response.getSelectedOption() == null ? response.getNumericAnswer() : response.getSelectedOption().getText(),
                response.getPhotos().stream().map(ResponsePhoto::getImageKey).toList(),
                response.getAwardedPoints(),
                response.getCorrect(),
                response.getTeacherComment(),
                typedResults(response),
                response.getConfidence() == null ? null : response.getConfidence().name());
    }

    /** The final results the student typed for a problem's requirements, labelled as on the paper: "a) 25". */
    private List<String> typedResults(ItemResponse response) {
        java.util.Map<Long, String> typed = response.getPartAnswers();
        if (typed.isEmpty()) {
            return List.of();
        }
        return partRepository.findByItemIdOrderByPosition(response.getItem().getId()).stream()
                .filter(part -> typed.containsKey(part.getId()))
                .map(part -> part.label() + ") " + typed.get(part.getId()))
                .toList();
    }

    private byte[] zip(User user, GdprExportData.Archive archive) {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(buffer)) {
            zip.putNextEntry(new ZipEntry("manifest.json"));
            zip.write(objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(archive));
            zip.closeEntry();

            addPhotos(zip, archive);
        } catch (JacksonException e) {
            throw new IllegalStateException("Could not serialize the export manifest", e);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not build the export archive", e);
        }
        return buffer.toByteArray();
    }

    private void addPhotos(ZipOutputStream zip, GdprExportData.Archive archive) throws IOException {
        for (GdprExportData.Attempt attempt : archive.attempts()) {
            for (GdprExportData.ResponseEntry response : attempt.responses()) {
                for (String key : response.photoFiles()) {
                    Resource photo;
                    try {
                        photo = fileService.loadImage(quizPhotosDir, key);
                    } catch (IOException missing) {
                        // A photo referenced in the DB but gone from disk shouldn't break the whole export.
                        continue;
                    }
                    zip.putNextEntry(new ZipEntry("photos/" + key));
                    try (InputStream in = photo.getInputStream()) {
                        in.transferTo(zip);
                    }
                    zip.closeEntry();
                }
            }
        }
        for (GdprExportData.Conversation conversation : archive.conversations()) {
            for (GdprExportData.MessageEntry message : conversation.messages()) {
                for (String key : message.imageFiles()) {
                    addPhoto(zip, key, "messages/");
                }
            }
        }
    }

    private void addPhoto(ZipOutputStream zip, String key, String prefix) throws IOException {
        Resource photo;
        try {
            photo = fileService.loadImage(prefix.equals("messages/") ? messageImagesDir : quizPhotosDir, key);
        } catch (IOException missing) {
            return;
        }
        zip.putNextEntry(new ZipEntry(prefix + key));
        try (InputStream in = photo.getInputStream()) {
            in.transferTo(zip);
        }
        zip.closeEntry();
    }
}
