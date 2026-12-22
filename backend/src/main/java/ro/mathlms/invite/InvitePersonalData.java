package ro.mathlms.invite;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

import java.time.Clock;

/** What {@code invite} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class InvitePersonalData {

    @Bean
    @Order(170)
    public ErasureStep inviteErasure(InviteLinkRepository links, Clock clock) {
        // Nobody may become the parent of an erased account: the student's unused parent links stop working.
        return erasure -> links.findOpenForStudent(erasure.userId(), clock.instant())
                        .forEach(link -> link.revoke(clock.instant()));
    }
}
