package ro.mathlms.quiz;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;
import ro.mathlms.storage.StorageProperties;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** What {@code quiz} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class QuizPersonalData {

    @Bean
    @Order(30)
    public ExportSection attemptExport(QuizAttemptRepository attempts, ItemResponseRepository responses,
                                       QuizItemPartRepository parts, StorageProperties storage) {
        return (userId, archive) -> {
            List<ExportedAttempt> own = attempts.findByStudentIdOrderByStartedAtDesc(userId).stream()
                    .map(attempt -> exported(attempt, responses, parts))
                    .toList();
            archive.put("attempts", own);
            own.forEach(attempt -> attempt.responses().forEach(response -> response.photoFiles()
                    .forEach(key -> archive.attach("photos/" + key, storage.quizPhotosDir(), key))));
            own.forEach(attempt -> attempt.responses().stream().map(ExportedResponse::teacherAudioFile).filter(Objects::nonNull)
                    .forEach(key -> archive.attach("audio/" + key, storage.teacherAudioDir(), key)));
        };
    }

    @Bean
    @Order(60)
    public ExportSection explanationExport(ExplanationRequests requests) {
        return (userId, archive) -> archive.put("explanationRequests", requests.ofStudent(userId).stream()
                .map(r -> new PendingExplanation(r.statement(), r.chosenOption(), r.requestedAt().toString()))
                .toList());
    }

    @Bean
    @Order(61)
    public ExportSection flagExport(ItemFlags flags) {
        return (userId, archive) -> archive.put("flaggedQuestions", flags.ofStudent(userId).stream()
                .map(f -> new FlaggedQuestion(f.statement(), f.reason().name(), f.note(), f.createdAt().toString()))
                .toList());
    }

    @Bean
    @Order(11)
    public ErasureStep flagErasure(ItemFlags flags) {
        return erasure -> flags.deleteForStudent(erasure.userId());
    }

    @Bean
    @Order(10)
    public ErasureStep quizErasure(ResponsePhotoRepository photos, ItemResponseRepository responses,
                                   QuizAttemptRepository attempts, StorageProperties storage) {
        return erasure -> {
            long userId = erasure.userId();
            // Detach the uploaded photos from the retained responses now; the files go only once that is committed, so a
            // rollback never leaves rows pointing at deleted files.
            erasure.deleteFilesAfterCommit(storage.quizPhotosDir(), photos.findImageKeysByStudentId(userId));
            photos.deleteByStudentId(userId);
            erasure.deleteFilesAfterCommit(storage.teacherAudioDir(), responses.findTeacherAudioKeysByStudentId(userId));
            // The teacher's comments are free text about the person and may name them; points and grades stay.
            responses.clearTeacherCommentsByStudentId(userId);
            attempts.clearTeacherCommentsByStudentId(userId);
        };
    }

    private static ExportedAttempt exported(QuizAttempt attempt, ItemResponseRepository responses,
                                            QuizItemPartRepository parts) {
        return new ExportedAttempt(
                attempt.getQuiz().getTitle(),
                attempt.getStatus().name(),
                attempt.getScore(),
                attempt.getStartedAt().toString(),
                Objects.toString(attempt.getSubmittedAt(), null),
                responses.findByAttemptId(attempt.getId()).stream().map(r -> exported(r, parts)).toList(),
                attempt.getTeacherComment());
    }

    private static ExportedResponse exported(ItemResponse response, QuizItemPartRepository parts) {
        return new ExportedResponse(
                response.getItem().getPosition(),
                response.getItem().getType().name(),
                response.getItem().getStatement(),
                response.getSelectedOption() == null ? response.getNumericAnswer() : response.getSelectedOption().getText(),
                response.getPhotos().stream().map(ResponsePhoto::getImageKey).toList(),
                inkByFile(response),
                response.getAwardedPoints(),
                response.getCorrect(),
                response.getTeacherComment(),
                typedResults(response, parts),
                response.getConfidence() == null ? null : response.getConfidence().name(),
                response.teacherAudioForStudent(),
                response.getCorrectedPoints());
    }

    /** What the teacher wrote on the photos, by the photo's file, once the student may see it. */
    private static Map<String, List<PhotoInk.Line>> inkByFile(ItemResponse response) {
        Map<Long, List<PhotoInk.Line>> ink = response.photoInkForStudent();
        if (ink.isEmpty()) {
            return Map.of();
        }
        return response.getPhotos().stream().filter(photo -> ink.containsKey(photo.getId()))
                .collect(Collectors.toMap(ResponsePhoto::getImageKey, photo -> ink.get(photo.getId())));
    }

    /** The final results the student typed for a problem's requirements, labelled as on the paper: "a) 25". */
    private static List<String> typedResults(ItemResponse response, QuizItemPartRepository parts) {
        Map<Long, String> typed = response.getPartAnswers();
        if (typed.isEmpty()) {
            return List.of();
        }
        return parts.findByItemIdOrderByPosition(response.getItem().getId()).stream()
                .filter(part -> typed.containsKey(part.getId()))
                .map(part -> part.label() + ") " + typed.get(part.getId()))
                .toList();
    }

    record ExportedAttempt(String quizTitle, String status, Integer score, String startedAt, String submittedAt,
                           List<ExportedResponse> responses, String teacherComment) {
    }

    record ExportedResponse(
            int itemPosition,
            String itemType,
            String itemStatement,
            String selectedOptionText,
            List<String> photoFiles, // S2: every page, in the order taken; each is in the ZIP under photos/
            Map<String, List<PhotoInk.Line>> teacherInk, // the teacher's lines on them, by file (fractions of the photo)
            Integer awardedPoints,
            Boolean correct,
            String teacherComment,
            List<String> typedResults, // V72: the final result typed per requirement, "a) 25"; empty = none
            String confidence, // V117: GUESS / THINK / SURE; null = not said
            String teacherAudioFile, // V139: the spoken comment, in the ZIP under audio/, once the grade is final; null = none
            Integer correctedPoints // V142: what the student's correction earned; null = not tried
    ) {
    }

    /** „Întrebarea asta e greșită" (V141), not closed by the teacher yet. */
    record FlaggedQuestion(String itemStatement, String reason, String note, String createdAt) {
    }

    /** „De ce am greșit?" asked about a wrong option and still waiting for the teacher (V70). */
    record PendingExplanation(String itemStatement, String chosenOption, String requestedAt) {
    }
}
