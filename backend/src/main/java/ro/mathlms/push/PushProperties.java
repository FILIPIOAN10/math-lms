package ro.mathlms.push;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app.push")
public record PushProperties(boolean enabled, String publicKey, String privateKey, String subject) {
    public PushProperties {
        publicKey = publicKey == null ? "" : publicKey.trim();
        privateKey = privateKey == null ? "" : privateKey.trim();
        subject = subject == null ? "" : subject.trim();
        if (enabled && (publicKey.isBlank() || privateKey.isBlank() || subject.isBlank())) {
            throw new IllegalStateException("PUSH_ENABLED requires VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT");
        }
    }
}
