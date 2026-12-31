package ro.mathlms.feedback;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

import java.util.Objects;

/** What {@code feedback} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class FeedbackPersonalData {

    @Bean
    @Order(170)
    public ExportSection feedbackExport(FeedbackRepository feedback) {
        return (userId, archive) -> archive.put("feedback", feedback.findByUserIdOrderById(userId).stream()
                .map(f -> new SentFeedback(f.getMessage(), f.getPage(), f.getUserAgent(), f.getCreatedAt().toString(),
                        f.getReply(), Objects.toString(f.getRepliedAt(), null)))
                .toList());
    }

    @Bean
    @Order(155)
    public ErasureStep feedbackErasure(FeedbackRepository feedback) {
        return erasure -> feedback.deleteByUserId(erasure.userId());
    }

    /** A message sent with „Spune-ne ce nu merge”. */
    record SentFeedback(String message, String page, String browser, String sentAt, String reply,
                        String repliedAt) {
    }
}
