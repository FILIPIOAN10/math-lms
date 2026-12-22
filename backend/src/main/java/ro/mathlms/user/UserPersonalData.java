package ro.mathlms.user;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code user} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class UserPersonalData {

    @Bean
    @Order(160)
    public ErasureStep parentLinkErasure(UserRepository users) {
        // A parent's children are unlinked: left on a tombstone, the link would also block a new parent.
        return erasure -> users.unlinkChildrenOf(erasure.userId());
    }
}
