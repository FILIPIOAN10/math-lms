package ro.mathlms.ingest;

import org.junit.jupiter.api.Test;
import ro.mathlms.ingest.PageExtractor.PageImage;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

class PageImageShrinkerTest {

    private static byte[] png(int width, int height) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }

    @Test
    void aLargePhotoComesOutWithItsLongEdgeAtTheLimitAsJpeg() throws IOException {
        PageImage shrunk = PageImageShrinker.shrink(new PageImage(png(4000, 3000), "image/png"), 1800);

        BufferedImage read = ImageIO.read(new ByteArrayInputStream(shrunk.bytes()));
        assertThat(read.getWidth()).isEqualTo(1800);
        assertThat(read.getHeight()).isEqualTo(1350);
        assertThat(shrunk.mediaType()).isEqualTo("image/jpeg");
    }

    @Test
    void aPortraitPhotoIsBoundByItsHeight() throws IOException {
        PageImage shrunk = PageImageShrinker.shrink(new PageImage(png(1500, 3000), "image/png"), 1800);

        BufferedImage read = ImageIO.read(new ByteArrayInputStream(shrunk.bytes()));
        assertThat(read.getHeight()).isEqualTo(1800);
        assertThat(read.getWidth()).isEqualTo(900);
    }

    @Test
    void aSmallPhotoIsSentAsItIs() throws IOException {
        PageImage original = new PageImage(png(1200, 900), "image/png");

        assertThat(PageImageShrinker.shrink(original, 1800)).isSameAs(original);
    }

    @Test
    void zeroMeansOffAndAnUnreadableFileIsLeftAlone() throws IOException {
        PageImage big = new PageImage(png(4000, 3000), "image/png");
        PageImage garbage = new PageImage(new byte[]{1, 2, 3}, "image/jpeg");

        assertThat(PageImageShrinker.shrink(big, 0)).isSameAs(big);
        assertThat(PageImageShrinker.shrink(garbage, 1800)).isSameAs(garbage);
    }
}
