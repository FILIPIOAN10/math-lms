package ro.mathlms.gdpr;

import tools.jackson.databind.JsonNode;

import java.util.List;

/**
 * The shape of a user's GDPR Art. 15 data export (serialized to {@code manifest.json} inside the
 * ZIP). Timestamps are ISO-8601 strings so the archive is stable and self-describing regardless of
 * Jackson date configuration. Uploaded rezolvare photos are added to the ZIP alongside this manifest.
 */
public final class GdprExportData {

    private GdprExportData() {
    }

    public record Profile(
            String email,
            String fullName,
            String role,
            String status,
            boolean emailVerified,
            boolean googleLinked,
            String parentEmail
    ) {}

    public record EnrolledClass(String className) {}

    public record ResponseEntry(
            int itemPosition,
            String itemType,
            String itemStatement,
            String selectedOptionText,
            List<String> photoFiles, // S2: every page, in the order taken; each is in the ZIP under photos/
            Integer awardedPoints,
            Boolean correct,
            String teacherComment,
            List<String> typedResults, // V72: the final result typed per requirement, "a) 25"; empty = none
            String confidence // V117: GUESS / THINK / SURE; null = not said
    ) {}

    public record Attempt(
            String quizTitle,
            String status,
            Integer score,
            String startedAt,
            String submittedAt,
            List<ResponseEntry> responses,
            String teacherComment
    ) {}

    /** One daily-review answer (E4). */
    public record ReviewEntry(
            String itemStatement,
            String selectedOptionText,
            boolean correct,
            String answeredAt,
            String confidence // GUESS / THINK / SURE; null = not said
    ) {}

    /** A question the AI box ("Nu înțeleg…") could not answer from the lessons, kept for the teacher (V69). */
    public record TutorQuestion(String question, String askedAt) {}

    /** „De ce am greșit?" asked about a wrong option and still waiting for the teacher (V70). */
    public record ExplanationRequest(String itemStatement, String chosenOption, String requestedAt) {}

    /** „Ținta la EN" (V84): the grade the student aims for, and their estimate on the day they set it. */
    public record EnGoal(double targetGrade, Double estimateWhenSet, String setOn) {}

    /** The estimated EN grade on one day (V84), as drawn on the plan's chart. */
    public record EnEstimate(String day, double grade, double low, double high) {}

    /** A step of „Planul până la EN" the student did (V116): the chapter's code, the step, the last time. */
    public record StudyPlanStep(String chapterCode, String step, String doneAt) {}

    /** An answer of the chapter practice page, kept a few hours for the plan's ticks (V121): chapter, right or not, when. */
    public record ChapterPracticeAnswer(String chapterCode, boolean correct, String answeredAt) {}

    /** One notification of the in-app bell (V86); {@code readAt} null = never read. */
    public record Notification(String type, String title, String body, String createdAt, String readAt) {}

    /** A badge earned (V89); {@code detail} = what it was for. */
    public record Badge(String code, String title, String detail, String earnedAt) {}

    /** The daily goal picked (V89): QUESTIONS or MINUTES, and how many. */
    public record DailyGoal(String kind, int target) {}

    /** One Monday summary (V90), as kept. */
    public record WeeklySummary(String weekStart, int questions, int minutes, int testsHandedIn, int homeworkMissed) {}

    /** A registered device/browser for PWA push. */
    public record PushSubscription(String endpoint, String p256dh, String auth, String userAgent,
                                   String createdAt, String lastUsedAt) {}

    public record PushPreference(String type, boolean enabled) {}

    /** One private conversation and its messages, including attached message photos in the ZIP. */
    public record Conversation(long id, Long teacherId, Long otherId, Long studentId, Long attemptId, Long itemId,
                               String subject, String createdAt, String resolvedAt, List<MessageEntry> messages) {}

    public record MessageEntry(long id, long senderId, String body, List<String> imageFiles,
                               String createdAt, String deletedAt) {}

    /** One formula of „Fișa mea de formule” (6.5); {@code own} = written by the student. */
    public record FormulaEntry(String chapter, String name, String latex, String note, boolean own, int box,
                               String dueOn) {}

    /** One entry of the mistake notebook („Caiet de greșeli”), with the student's note. */
    public record MistakeEntry(Long id, Long itemId, String source, Long firstAttemptId, String firstWrongAt,
                               String lastWrongAt, int correctStreak, String lastCorrectOn, String learnedAt,
                               String studentNote) {}

    /**
     * A progress report for the parents (7.4): the teacher's comment and, once sent, the report as the parent got it;
     * {@code sharedAt} and {@code report} null = not sent yet.
     */
    public record ProgressReport(String className, String from, String to, String teacherComment, String sharedAt,
                                 JsonNode report) {}

    public record Archive(
            String exportedAt,
            Profile profile,
            List<EnrolledClass> enrollments,
            List<Attempt> attempts,
            List<ReviewEntry> reviews,
            List<TutorQuestion> tutorQuestions,
            List<ExplanationRequest> explanationRequests,
            EnGoal enGoal, // null = no target set
            List<EnEstimate> enEstimateHistory,
            List<StudyPlanStep> studyPlanSteps,
            List<ChapterPracticeAnswer> chapterPracticeAnswers,
            List<Notification> notifications,
            List<Badge> badges,
            DailyGoal dailyGoal, // null = none picked
            List<WeeklySummary> weeklySummaries,
            List<PushSubscription> pushSubscriptions,
            List<PushPreference> pushPreferences,
            String pushQuietFrom,
            String pushQuietTo,
            List<Conversation> conversations,
            List<FormulaEntry> formulaSheet,
            List<MistakeEntry> mistakeNotebook,
            List<ProgressReport> progressReports
    ) {}
}
