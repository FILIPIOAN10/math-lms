package ro.mathlms.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Where the web app is reached: the links in emails, invites, the calendar feed and the Google sign-in redirect. */
@ConfigurationProperties(prefix = "app.frontend")
public record FrontendProperties(String baseUrl) {
}
