package ro.mathlms.push;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class PushConfiguration {
    @Bean
    @ConditionalOnProperty(prefix = "app.push", name = "enabled", havingValue = "true")
    PushSender webPushSender(PushProperties properties) {
        return new WebPushSender(properties);
    }

    @Bean
    @ConditionalOnProperty(prefix = "app.push", name = "enabled", havingValue = "false", matchIfMissing = true)
    PushSender fakePushSender() {
        return new FakePushSender();
    }
}
