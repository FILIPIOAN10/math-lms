package ro.mathlms.common;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Only YouTube's two kinds of link are read, and only down to the clip's id. */
class VideoLinkTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
            "https://m.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ",
            "  https://youtu.be/dQw4w9WgXcQ?si=abc  ",
            "youtu.be/dQw4w9WgXcQ",
            "http://WWW.YouTube.com/watch?v=dQw4w9WgXcQ"
    })
    void theClipsIdIsReadFromTheLink(String link) {
        assertThat(VideoLink.idOf(link)).isEqualTo("dQw4w9WgXcQ");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://vimeo.com/123456",
            "https://youtube.com.evil.ro/watch?v=dQw4w9WgXcQ",
            "https://evil.ro/?u=https://youtu.be/dQw4w9WgXcQ",
            "https://youtu.be@evil.ro/dQw4w9WgXcQ",
            "javascript:alert(1)",
            "javascript://youtu.be/dQw4w9WgXcQ",
            "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "https://www.youtube.com/watch?v=scurt",
            "https://youtu.be/dQw4w9WgXcQ/altceva",
            "https://www.youtube.com/watch?v=dQw4w9WgXc\"",
            "dQw4w9WgXcQ",
            "ceva text"
    })
    void anythingElseIsRefusedWithWhatIsAccepted(String link) {
        assertThatThrownBy(() -> VideoLink.idOf(link)).isInstanceOf(IllegalArgumentException.class)
                .hasMessage(VideoLink.REFUSED);
    }

    @Test
    void noLinkIsNoClip() {
        assertThat(VideoLink.idOf(null)).isNull();
        assertThat(VideoLink.idOf("   ")).isNull();
    }
}
