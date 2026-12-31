package ro.mathlms.storage;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** A recording is known by its first bytes: the browser's WebM or Safari's MP4, at most a megabyte. */
class AudioUploadTest {

    /** The start of what Chrome records: the EBML header with its document type. */
    static final byte[] WEBM = bytes("\u001A\u0045\u00DF\u00A3\u009FB\u0086\u0081\u0001B\u00F7\u0081\u0001B\u0082\u0084webmB\u0087\u0081\u0004sunet");
    static final byte[] MP4 = bytes("\u0000\u0000\u0000\u001Cftypiso5sunet");

    @Test
    void knowsBothKindsWhateverTheUploadCallsItself() {
        assertThat(AudioUpload.read(file("x.html", "text/html", WEBM)).kind()).isEqualTo(AudioUpload.Kind.WEBM);
        assertThat(AudioUpload.read(file("x.webm", "audio/webm", MP4)).kind()).isEqualTo(AudioUpload.Kind.MP4);
        assertThat(AudioUpload.Kind.ofName("3f.mp4").type()).hasToString("audio/mp4");
        assertThat(AudioUpload.Kind.ofName("3f.webm").type()).hasToString("audio/webm");
    }

    @ParameterizedTest
    @ValueSource(strings = {"<html><script>alert(1)</script>", "ID3 an mp3", "ftyp", "abc",
            "\u001A\u0045\u00DF\u00A3 matroska, a film"})
    void anythingElseIsRefused(String content) {
        assertThatThrownBy(() -> AudioUpload.read(file("voce.webm", "audio/webm", bytes(content))))
                .isInstanceOf(InvalidAudioUploadException.class).hasMessageContaining("nu e o înregistrare");
    }

    @Test
    void aFilmIsRefusedEvenWithTheRightContainer() {
        byte[] sound = bytes("\u0000\u0000\u0000\u001Cftypiso5....hdlr\0\0\0\0\0\0\0\0soun video in a name");
        assertThat(AudioUpload.read(file("v.mp4", "audio/mp4", sound)).kind()).isEqualTo(AudioUpload.Kind.MP4);

        byte[] film = bytes("\u0000\u0000\u0000\u001Cftypiso5....hdlr\0\0\0\0\0\0\0\0soun....hdlr\0\0\0\0\0\0\0\0vide");
        assertThatThrownBy(() -> AudioUpload.read(file("v.mp4", "audio/mp4", film)))
                .isInstanceOf(InvalidAudioUploadException.class).hasMessage("Fișierul conține imagine, nu doar sunet.");
        for (String codec : new String[] {"V_VP9", "V_AV1", "V_MPEG4/ISO/AVC"}) {
            byte[] webm = bytes(new String(WEBM, StandardCharsets.ISO_8859_1) + "A_OPUS" + codec);
            assertThatThrownBy(() -> AudioUpload.read(file("v.webm", "audio/webm", webm)))
                    .isInstanceOf(InvalidAudioUploadException.class).hasMessageContaining("conține imagine");
        }
    }

    @Test
    void nothingOrMoreThanAMegabyteIsRefused() {
        assertThatThrownBy(() -> AudioUpload.read(file("voce.webm", "audio/webm", new byte[0])))
                .isInstanceOf(InvalidAudioUploadException.class);
        assertThat(AudioUpload.read(file("v", null, Arrays.copyOf(WEBM, AudioUpload.MAX_BYTES))).content())
                .hasSize(AudioUpload.MAX_BYTES);
        assertThatThrownBy(() -> AudioUpload.read(file("v", null, Arrays.copyOf(WEBM, AudioUpload.MAX_BYTES + 1))))
                .isInstanceOf(InvalidAudioUploadException.class).hasMessageContaining("prea lungă");
    }

    private static MockMultipartFile file(String name, String type, byte[] content) {
        return new MockMultipartFile("file", name, type, content);
    }

    private static byte[] bytes(String latin1) {
        return latin1.getBytes(StandardCharsets.ISO_8859_1);
    }
}
