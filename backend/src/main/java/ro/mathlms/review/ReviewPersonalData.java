package ro.mathlms.review;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

import java.util.List;

/** What {@code review} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ReviewPersonalData {

    @Bean
    @Order(40)
    public ExportSection reviewExport(ReviewAnswerRepository reviews) {
        return (userId, archive) -> archive.put("reviews", reviews.findByStudentIdIn(List.of(userId)).stream()
                .map(r -> new ReviewEntry(r.getItem().getStatement(),
                        r.getOption() == null ? null : r.getOption().getText(), r.isCorrect(), r.getAnsweredAt().toString(),
                        r.getConfidence() == null ? null : r.getConfidence().name()))
                .toList());
    }

    @Bean
    @Order(80)
    public ExportSection practiceExport(ChapterPracticeLog practiceLog) {
        return (userId, archive) -> archive.put("chapterPracticeAnswers", practiceLog.of(userId).stream()
                .map(a -> new PracticeAnswer(a.chapterCode(), a.correct(), a.answeredAt().toString()))
                .toList());
    }

    @Bean
    @Order(60)
    public ErasureStep practiceErasure(ChapterPracticeLog practiceLog) {
        // the practice page's answers kept for the plan's ticks (V121)
        return erasure -> practiceLog.eraseStudent(erasure.userId());
    }

    /** One daily-review answer (E4); {@code confidence} GUESS / THINK / SURE, null = not said. */
    record ReviewEntry(String itemStatement, String selectedOptionText, boolean correct, String answeredAt,
                       String confidence) {
    }

    /** An answer of the chapter practice page, kept a few hours for the plan's ticks (V121). */
    record PracticeAnswer(String chapterCode, boolean correct, String answeredAt) {
    }
}
