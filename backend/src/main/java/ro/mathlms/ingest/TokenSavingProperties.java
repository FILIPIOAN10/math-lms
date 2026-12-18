package ro.mathlms.ingest;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Work the AI no longer has to do ({@code app.ai.savings.*}).
 *
 * @param shareReadings   the same pages already read for any teacher are reused, not only the uploader's own. Off by
 *                        default: AiImportIntegrationTest#anotherTeachersReadingOfTheSamePagesIsNotReused pins the
 *                        per-teacher behaviour. A teacher can only hit the cache with byte-identical pages, so nothing
 *                        is learnt that the teacher does not already hold; turn it on once the school agrees.
 * @param textLayer       a born-digital PDF (an official EN paper) read from its own text, with no AI call: OFF; SHADOW
 *                        reads it once the upload is stored ({@link TextLayerShadow}) and logs whether it would have
 *                        been used, but still asks the AI; ON uses it when every question passes the checks in
 *                        {@link EnPaperParser}, the AI otherwise.
 * @param chapterMatching EN chapter proposals: AI for every question (as before); HYBRID keyword rules first and the AI
 *                        only for the questions they cannot place with confidence; LOCAL never calls the AI.
 */
@ConfigurationProperties(prefix = "app.ai.savings")
public record TokenSavingProperties(
        @DefaultValue("false") boolean shareReadings,
        @DefaultValue("SHADOW") TextLayerMode textLayer,
        @DefaultValue("HYBRID") ChapterMatchingMode chapterMatching
) {

    public enum TextLayerMode { OFF, SHADOW, ON }

    public enum ChapterMatchingMode { AI, HYBRID, LOCAL }

    /** As before this class existed: every saving off. For tests that predate it. */
    static TokenSavingProperties none() {
        return new TokenSavingProperties(false, TextLayerMode.OFF, ChapterMatchingMode.AI);
    }
}
