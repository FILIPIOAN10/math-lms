package ro.mathlms.consent;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;

/** The version noted with every agreement is the day written on the page people read. */
class PrivacyNoticeTest {

    @Test
    void thePageCarriesTheDayOfTheVersionNotedWithAnAgreement() throws IOException {
        String page = Files.readString(Path.of("..", "frontend", "src", "pages", "PrivacyPage.tsx"));
        String day = LocalDate.parse(PrivacyProperties.NOTICE_VERSION)
                .format(DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.forLanguageTag("ro")));

        assertThat(page).contains("const VERSION = '" + day + "'");
    }
}
