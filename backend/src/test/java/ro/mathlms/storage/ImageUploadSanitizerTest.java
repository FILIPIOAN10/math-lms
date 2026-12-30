package ro.mathlms.storage;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Phase 4: an upload is judged by its bytes, re-encoded without metadata, and bounded before it is decoded. */
class ImageUploadSanitizerTest {

    private static final long LIMIT = ImageUploadSanitizer.STUDENT_PHOTO_MAX_BYTES;

    private static MultipartFile upload(String name, String type, byte[] bytes) {
        return new MockMultipartFile("file", name, type, bytes);
    }

    private static BufferedImage decode(MultipartFile file) throws Exception {
        return ImageIO.read(new ByteArrayInputStream(file.getBytes()));
    }

    private static boolean contains(byte[] haystack, String needle) {
        return new String(haystack, StandardCharsets.ISO_8859_1).contains(needle);
    }

    @Test
    void aPhoneJpegLosesItsExifAndGpsAndIsTurnedUpright() throws Exception {
        byte[] withExif = TestImages.jpegWithExif(80, 40, 6); // 6 = the phone was held upright: rotate 90°
        assertThat(contains(withExif, "Exif")).isTrue();

        MultipartFile clean = ImageUploadSanitizer.sanitize(upload("IMG_0001.jpg", "image/jpeg", withExif), LIMIT);

        assertThat(clean.getContentType()).isEqualTo("image/jpeg");
        assertThat(clean.getOriginalFilename()).isEqualTo("upload.jpg");
        assertThat(contains(clean.getBytes(), "Exif")).isFalse();
        BufferedImage image = decode(clean);
        assertThat(image.getWidth()).isEqualTo(40);  // rotated: width and height swapped
        assertThat(image.getHeight()).isEqualTo(80);
    }

    /**
     * However the phone was held, the teacher sees the page upright. The stored corners are 1 2 3 4 (top left, then
     * clockwise); each row says which of them must end up top left, top right, bottom right and bottom left. It comes
     * from what EXIF says of the orientation: where the stored first row and first column belong.
     */
    @ParameterizedTest(name = "orientation {0}: first row {1}, first column {2}")
    @CsvSource({
            "1, top,    left,   1 2 3 4",
            "2, top,    right,  2 1 4 3",
            "3, bottom, right,  3 4 1 2",
            "4, bottom, left,   4 3 2 1",
            "5, left,   top,    1 4 3 2",
            "6, right,  top,    4 1 2 3",
            "7, right,  bottom, 3 2 1 4",
            "8, left,   bottom, 2 3 4 1",
    })
    void everyWayOfHoldingThePhoneGivesAnUprightPhoto(int orientation, String row, String column, String corners)
            throws Exception {
        int[] greys = {20, 90, 160, 235};
        for (ByteOrder order : List.of(ByteOrder.LITTLE_ENDIAN, ByteOrder.BIG_ENDIAN)) {
            byte[] photo = TestImages.jpegOfQuarters(96, 64, greys, orientation, order);

            BufferedImage image = decode(ImageUploadSanitizer.sanitize(upload("IMG_0001.jpg", "image/jpeg", photo), LIMIT));

            boolean onItsSide = orientation >= 5;
            assertThat(image.getWidth()).as("width, %s", order).isEqualTo(onItsSide ? 64 : 96);
            assertThat(image.getHeight()).as("height, %s", order).isEqualTo(onItsSide ? 96 : 64);
            int right = image.getWidth() * 3 / 4;
            int bottom = image.getHeight() * 3 / 4;
            String seen = String.join(" ", corner(image, right / 3, bottom / 3, greys), corner(image, right, bottom / 3, greys),
                    corner(image, right, bottom, greys), corner(image, right / 3, bottom, greys));
            assertThat(seen).as("corners, %s", order).isEqualTo(corners);
        }
    }

    /** Which stored corner (1-4) this pixel comes from: the nearest grey, since a JPEG changes it a little. */
    private static String corner(BufferedImage image, int x, int y, int[] greys) {
        int grey = image.getRGB(x, y) & 0xff;
        for (int i = 0; i < greys.length; i++) {
            if (Math.abs(greys[i] - grey) < 20) return String.valueOf(i + 1);
        }
        return "grey " + grey;
    }

    @Test
    void anOrientationThatDoesNotExistLeavesThePhotoAsItIs() throws Exception {
        for (int orientation : new int[]{0, 9}) {
            byte[] photo = TestImages.jpegWithExif(80, 40, orientation);
            assertThat(decode(ImageUploadSanitizer.sanitize(upload("p.jpg", "image/jpeg", photo), LIMIT)).getWidth()).isEqualTo(80);
        }
    }

    @Test
    void aPngStaysAPng() throws Exception {
        MultipartFile clean = ImageUploadSanitizer.sanitize(upload("pagina.png", "image/png", TestImages.png(30, 20)), LIMIT);

        assertThat(clean.getContentType()).isEqualTo("image/png");
        assertThat(decode(clean).getWidth()).isEqualTo(30);
    }

    @Test
    void theNameAndTypeTheBrowserSentDoNotMatter() throws Exception {
        // A real JPEG labelled as text is still a JPEG; text labelled as a JPEG is refused.
        assertThat(ImageUploadSanitizer.sanitize(upload("x.txt", "text/plain", TestImages.jpeg(10, 10)), LIMIT)
                .getContentType()).isEqualTo("image/jpeg");
        assertThatThrownBy(() -> ImageUploadSanitizer.sanitize(
                upload("x.jpg", "image/jpeg", "<svg onload=alert(1)>".getBytes()), LIMIT))
                .isInstanceOf(InvalidImageUploadException.class);
    }

    @Test
    void aPdfOrAnEmptyFileIsNotAnImage() {
        assertThatThrownBy(() -> ImageUploadSanitizer.sanitize(upload("x.pdf", "application/pdf",
                "%PDF-1.7\n".getBytes()), LIMIT)).isInstanceOf(InvalidImageUploadException.class);
        assertThatThrownBy(() -> ImageUploadSanitizer.sanitize(upload("x.jpg", "image/jpeg", new byte[0]), LIMIT))
                .isInstanceOf(InvalidImageUploadException.class);
        assertThat(ImageUploadSanitizer.hasPdfSignature("%PDF-1.7".getBytes())).isTrue();
        assertThat(ImageUploadSanitizer.hasPdfSignature(TestImages.png(2, 2))).isFalse();
    }

    @Test
    void aHugeCanvasIsRefusedBeforeItIsDecoded() {
        // 13 000 px wide but a few KB: a decompression bomb in miniature.
        byte[] wide = TestImages.png(13_000, 1);

        assertThatThrownBy(() -> ImageUploadSanitizer.sanitize(upload("wide.png", "image/png", wide), LIMIT))
                .isInstanceOf(InvalidImageUploadException.class)
                .hasMessageContaining("dimensiuni");
    }

    @Test
    void tooManyBytesAreRefused() {
        byte[] image = TestImages.jpeg(50, 50);

        assertThatThrownBy(() -> ImageUploadSanitizer.sanitize(upload("p.jpg", "image/jpeg", image), image.length - 1))
                .isInstanceOf(InvalidImageUploadException.class)
                .hasMessageContaining("prea mare");
    }

    @Test
    void aLargePhotoIsScaledDownToTheLongSideLimit() throws Exception {
        MultipartFile clean = ImageUploadSanitizer.sanitize(
                upload("big.jpg", "image/jpeg", TestImages.jpeg(ImageUploadSanitizer.MAX_SIDE + 400, 100)), LIMIT);

        assertThat(decode(clean).getWidth()).isEqualTo(ImageUploadSanitizer.MAX_SIDE);
    }
}
