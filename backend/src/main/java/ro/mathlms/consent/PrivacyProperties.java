package ro.mathlms.consent;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Who answers for the pupils' data, as the privacy page names them ({@code PRIVACY_OPERATOR}: the person or the company;
 * {@code PRIVACY_CONTACT}: the email they are reached at). Never made up: while they are empty, the page says so.
 */
@ConfigurationProperties(prefix = "app.privacy")
public record PrivacyProperties(String operator, String contact) {

    /**
     * The version of the text on the page (frontend/src/pages/PrivacyPage.tsx), kept with every answer. Raise it when
     * the meaning changes: what is kept, why, who gets it, for how long.
     */
    static final String NOTICE_VERSION = "2026-12-23";
}
