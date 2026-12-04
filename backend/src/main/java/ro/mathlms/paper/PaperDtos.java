package ro.mathlms.paper;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItemType;

import java.time.Instant;
import java.util.List;

/** 7.3: the shapes of a printing, one printed variant (with its barem) and a paper attempt. */
public final class PaperDtos {

    private PaperDtos() {
    }

    public record CreatePrintRequest(@NotNull Long classId, int variants) {
    }

    public record PrintCreatedDto(Long printId, String token, int variants, List<String> letters) {
    }

    /** The teacher scans a sheet in for a student: who wrote it and which variant they had. */
    public record ScanRequest(@NotNull Long studentId, @NotNull @Pattern(regexp = "[A-D]") String letter) {
    }

    /** One printing and its class roster, with what came back per student. */
    public record PrintDto(Long printId, Long quizId, String quizTitle, Long classId, String className, int variants,
                           List<String> letters, String token, Instant createdAt, List<RosterRowDto> students) {
    }

    public record RosterRowDto(Long studentId, String name, Long attemptId, String letter, QuizAttemptStatus status,
                               int pages) {
    }

    /** One printed variant: the questions in its order, each with its barem (correct letter, answer, solution). */
    public record VariantDto(Long printId, Long quizId, String quizTitle, String className, String letter,
                             int variants, String token, int maxScore, List<VariantItemDto> items) {
    }

    public record VariantItemDto(Long id, int number, QuizItemType type, String section, String statement, int points,
                                 String image, List<VariantOptionDto> options, List<VariantPartDto> parts,
                                 String correctLetter, String answer, String solution) {
    }

    public record VariantOptionDto(String letter, String text, boolean correct) {
    }

    public record VariantPartDto(String label, String statement, int points, String solution) {
    }

    /**
     * A paper attempt as the upload page shows it: the photos go to {@code photoItemId} (the first open question; null
     * when the test is all grile), the grile come in the sheet's order with the sheet's letters.
     */
    public record PaperAttemptDto(Long attemptId, Long quizId, String quizTitle, String letter,
                                  QuizAttemptStatus status, Instant uploadUntil, Long photoItemId, List<Long> photoIds,
                                  List<ChoiceDto> choices, String studentName) {
    }

    public record ChoiceDto(Long itemId, int number, String statement, List<ChoiceOptionDto> options,
                            Long selectedOptionId) {
    }

    public record ChoiceOptionDto(Long id, String letter, String text) {
    }
}
