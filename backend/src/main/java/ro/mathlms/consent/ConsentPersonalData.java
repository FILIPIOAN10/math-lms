package ro.mathlms.consent;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.List;

/** What {@code consent} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ConsentPersonalData {

    @Bean
    @Order(15)
    public ExportSection consentExport(UserRepository users, StudentConsentRepository consents) {
        return (userId, archive) -> {
            User user = users.findById(userId).orElseThrow();
            archive.put("consent", user.getRole() != Role.STUDENT ? null
                    : exported(user, consents.findById(userId).orElseGet(() -> new StudentConsent(userId))));
            archive.put("consentsGivenAsParent", consents.findByRecordedByAndAnsweredBy(userId, AnsweredBy.PARENT_ACCOUNT)
                    .stream().map(c -> new GivenAsParent(text(c.getAnsweredAt()), c.getNoticeVersion())).toList());
        };
    }

    @Bean
    @Order(165)
    public ErasureStep consentErasure(StudentConsentRepository consents) {
        return erasure -> {
            consents.deleteAllByIdInBatch(List.of(erasure.userId()));
            consents.forgetAddress(erasure.email());
        };
    }

    private static ExportedConsent exported(User student, StudentConsent consent) {
        return new ExportedConsent(student.getConsentState(), student.isAiConsent(), consent.getParentEmail(),
                text(consent.getSentAt()), consent.getAnsweredBy(), text(consent.getAnsweredAt()),
                consent.getParentName(), consent.getNoticeVersion());
    }

    private static String text(Instant instant) {
        return instant == null ? null : instant.toString();
    }

    /** The agreement for this student's account, and where the request for it went. */
    record ExportedConsent(ConsentState state, boolean ai, String requestSentTo, String requestSentAt,
                           AnsweredBy answeredBy, String answeredAt, String parentName, String privacyNoticeVersion) {
    }

    /** An answer given from this parent's account; the child is not named, as in the rest of a parent's export. */
    record GivenAsParent(String answeredAt, String privacyNoticeVersion) {
    }
}
