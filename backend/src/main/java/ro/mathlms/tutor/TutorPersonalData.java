package ro.mathlms.tutor;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code tutor} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class TutorPersonalData {

    @Bean
    @Order(50)
    public ExportSection tutorExport(StudentTutorService studentTutor) {
        return (userId, archive) -> archive.put("tutorQuestions", studentTutor.questionsOf(userId).stream()
                .map(q -> new AskedQuestion(q.question(), q.askedAt().toString()))
                .toList());
    }

    @Bean
    @Order(40)
    public ErasureStep tutorErasure(StudentTutorService studentTutor) {
        // the AI box's unanswered questions (their own words) and its day counters
        return erasure -> studentTutor.eraseStudent(erasure.userId());
    }

    /** A question the AI box ("Nu înțeleg…") could not answer from the lessons, kept for the teacher (V69). */
    record AskedQuestion(String question, String askedAt) {
    }
}
