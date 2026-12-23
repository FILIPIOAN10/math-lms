package ro.mathlms.user;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code user} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class UserPersonalData {

    @Bean
    @Order(10)
    public ExportSection profileExport(UserRepository users) {
        return (userId, archive) -> {
            User user = users.findById(userId).orElseThrow();
            archive.put("profile", new Profile(
                    user.getEmail(),
                    user.getFullName(),
                    user.getRole() == null ? null : user.getRole().name(),
                    user.getStatus().name(),
                    user.isEmailVerified(),
                    user.getGoogleId() != null,
                    user.getParent() == null ? null : user.getParent().getEmail()));
        };
    }

    @Bean
    @Order(160)
    public ErasureStep parentLinkErasure(UserRepository users) {
        // A parent's children are unlinked: left on a tombstone, the link would also block a new parent.
        return erasure -> users.unlinkChildrenOf(erasure.userId());
    }

    record Profile(String email, String fullName, String role, String status, boolean emailVerified,
                   boolean googleLinked, String parentEmail) {
    }
}
