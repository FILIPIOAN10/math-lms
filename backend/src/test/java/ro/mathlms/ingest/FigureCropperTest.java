package ro.mathlms.ingest;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Cutting a figure out of a page photo: the 0-1000 box maps onto the pixels, whatever the page's size. */
class FigureCropperTest {

    /** A 2000 x 1000 white page with a black block at x 600-1000, y 200-500 (the "drawing"). */
    private static byte[] page(String format) throws IOException {
        BufferedImage image = new BufferedImage(2000, 1000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 2000, 1000);
        g.setColor(Color.BLACK);
        g.fillRect(600, 200, 400, 300);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, format, out);
        return out.toByteArray();
    }

    @Test
    void cutsTheBoxOutOfThePageAsAPng() throws IOException {
        // [ymin, xmin, ymax, xmax] on 0-1000: y 200..500 of 1000 px, x 300..500 of 2000 px = the black block
        byte[] png = FigureCropper.crop(page("png"), List.of(200, 300, 500, 500));

        assertThat(png[0] & 0xFF).isEqualTo(0x89); // PNG magic number: no JPEG blur around thin lines
        assertThat(png[1]).isEqualTo((byte) 'P');
        assertThat(png[2]).isEqualTo((byte) 'N');
        assertThat(png[3]).isEqualTo((byte) 'G');
        BufferedImage figure = ImageIO.read(new ByteArrayInputStream(png));
        assertThat(figure.getWidth()).isEqualTo(400);
        assertThat(figure.getHeight()).isEqualTo(300);
        assertThat(new Color(figure.getRGB(200, 150)).getRed()).isLessThan(40); // the inside is the drawing
    }

    @Test
    void readsJpegPagesTooAndKeepsTheCutInsideThePage() throws IOException {
        byte[] cut = FigureCropper.crop(page("jpg"), List.of(900, 950, 1000, 1000));

        BufferedImage figure = ImageIO.read(new ByteArrayInputStream(cut));
        // 100x100 inside the page, then enlarged three times because it is small
        assertThat(figure.getWidth()).isEqualTo(300);
        assertThat(figure.getHeight()).isEqualTo(300);
    }

    @Test
    void turnsThePhotosGreyPaperWhiteAndKeepsTheInkDark() throws IOException {
        // A photographed page: warm grey paper, a dark grey line drawing across most of it.
        BufferedImage image = new BufferedImage(1000, 1000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(new Color(205, 200, 190));
        g.fillRect(0, 0, 1000, 1000);
        g.setColor(new Color(70, 70, 70));
        for (int x = 120; x < 880; x += 60) {
            g.fillRect(x, 100, 4, 800);
        }
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);

        BufferedImage figure = ImageIO.read(new ByteArrayInputStream(
                FigureCropper.crop(out.toByteArray(), List.of(0, 0, 1000, 1000))));

        assertThat(figure.getRGB(50, 50) & 0xFFFFFF).as("paper").isEqualTo(0xFFFFFF);
        assertThat(figure.getRGB(150, 500) & 0xFFFFFF).as("paper between the lines").isEqualTo(0xFFFFFF);
        assertThat(new Color(figure.getRGB(121, 500)).getRed()).as("ink, no lighter than it was").isLessThanOrEqualTo(70);
    }

    @Test
    void aSmallCutIsEnlargedBeforeCleaningSoItsLettersDoNotRunTogether() throws IOException {
        // 200 x 150 px of the page (x 600-800, y 200-350): too few pixels for the darkening and sharpening
        byte[] cut = FigureCropper.crop(page("png"), List.of(200, 300, 350, 400));

        BufferedImage figure = ImageIO.read(new ByteArrayInputStream(cut));
        assertThat(figure.getWidth()).isEqualTo(600); // three times larger, the most it is enlarged
        assertThat(figure.getHeight()).isEqualTo(450);
        assertThat(new Color(figure.getRGB(300, 225)).getRed()).isLessThan(40); // still the drawing
    }

    @Test
    void aCutOfDecentSizeKeepsItsPixels() throws IOException {
        // 400 px wide: enough to clean as it is
        BufferedImage figure = ImageIO.read(new ByteArrayInputStream(
                FigureCropper.crop(page("png"), List.of(200, 300, 500, 500))));
        assertThat(figure.getWidth()).isEqualTo(400);
    }

    @Test
    void keepsTheWholePageSoTheCutCanBeMovedAnywhereLater() throws IOException {
        // The AI's box can be far off: the teacher must be able to reach every part of the drawing.
        FigureCropper.Region region = FigureCropper.region(page("png"), List.of(200, 300, 500, 500));

        BufferedImage kept = ImageIO.read(new ByteArrayInputStream(region.bytes()));
        assertThat(kept.getWidth()).isEqualTo(2000);
        assertThat(kept.getHeight()).isEqualTo(1000);
        assertThat(region.box()).containsExactly(200, 300, 500, 500);
        BufferedImage again = ImageIO.read(new ByteArrayInputStream(FigureCropper.crop(region.bytes(), region.box())));
        assertThat(again.getWidth()).isEqualTo(400);
        assertThat(again.getHeight()).isEqualTo(300);
    }

    @Test
    void aJpegPageIsKeptByteForByte() throws IOException {
        byte[] page = page("jpg");

        FigureCropper.Region region = FigureCropper.region(page, List.of(0, 0, 100, 1200));

        assertThat(region.bytes()).isEqualTo(page);
        assertThat(region.box()).containsExactly(0, 0, 100, 1000); // inside the page
    }

    @Test
    void cleaningWhitensTheShadowAlongTheEdgeButKeepsAShadedAreaInside() {
        // a photo's paper (220), the spine's shadow darkening the right sixth (to 90), a grey filled square inside (120)
        BufferedImage cut = new BufferedImage(600, 400, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < 400; y++) {
            for (int x = 0; x < 600; x++) {
                int v = x < 500 ? 220 : 220 - (x - 500) * 130 / 100;
                if (x >= 200 && x < 300 && y >= 150 && y < 250) {
                    v = 120;
                }
                cut.setRGB(x, y, v << 16 | v << 8 | v);
            }
        }

        BufferedImage clean = FigureCropper.enhance(cut);

        assertThat(clean.getRGB(100, 100) & 0xFFFFFF).isEqualTo(0xFFFFFF); // the paper
        assertThat(clean.getRGB(590, 200) & 0xFFFFFF).isEqualTo(0xFFFFFF); // the shadow, now paper
        assertThat(clean.getRGB(250, 200) & 0xFF).isLessThan(140); // the shaded square stays shaded
    }

    @Test
    void somethingThatIsNotAnImageIsAnError() {
        assertThatThrownBy(() -> FigureCropper.crop(new byte[]{1, 2, 3}, List.of(0, 0, 500, 500)))
                .isInstanceOf(IOException.class);
    }
}
