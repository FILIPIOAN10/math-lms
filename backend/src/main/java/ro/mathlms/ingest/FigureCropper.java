package ro.mathlms.ingest;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.awt.image.ConvolveOp;
import java.awt.image.Kernel;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;

/**
 * Cuts a figure out of a page photo: {@code box} is {@code [ymin, xmin, ymax, xmax]} on the 0-1000 scale the AI (and
 * the review screen) use, mapped onto the photo's own pixels (the browser already turned them upright and stripped their
 * EXIF before upload, so the AI saw these same pixels). The cut is cleaned for the question card - the photo's grey or
 * yellowish paper turned white, the ink darkened and slightly sharpened - and saved as a PNG, which keeps thin lines and
 * small letters free of JPEG blur; a cut too big for that goes as a JPEG.
 */
final class FigureCropper {

    /** Under the question pictures' upload limit (4 MB), with room to spare. */
    private static final int MAX_PNG_BYTES = 3_500_000;
    private static final float JPEG_QUALITY = 0.92f;

    private FigureCropper() {
    }

    static byte[] crop(byte[] page, List<Integer> box) throws IOException {
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(page));
        if (image == null) {
            throw new IOException("not an image ImageIO can read");
        }
        int width = image.getWidth();
        int height = image.getHeight();
        int x0 = Math.clamp((long) box.get(1) * width / 1000, 0, width - 1);
        int y0 = Math.clamp((long) box.get(0) * height / 1000, 0, height - 1);
        int x1 = Math.clamp((long) box.get(3) * width / 1000, x0 + 1, width);
        int y1 = Math.clamp((long) box.get(2) * height / 1000, y0 + 1, height);
        // Drawn onto a plain RGB canvas: JPEG has no alpha, and a PNG page may have one.
        BufferedImage figure = new BufferedImage(x1 - x0, y1 - y0, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = figure.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, figure.getWidth(), figure.getHeight());
        g.drawImage(image.getSubimage(x0, y0, x1 - x0, y1 - y0), 0, 0, null);
        g.dispose();
        BufferedImage clean = enhance(figure);
        byte[] png = png(clean);
        return png.length <= MAX_PNG_BYTES ? png : jpeg(clean);
    }

    /**
     * The paper white, the ink darker. Most of a figure's cut is paper, so the 80th percentile of brightness is the
     * paper's: anything within 25 of it (at least 160) becomes white; what is darker is scaled down on a curve from the
     * darkest 5%, which keeps the soft edges of a line instead of making it jagged.
     */
    static BufferedImage enhance(BufferedImage source) {
        int w = source.getWidth();
        int h = source.getHeight();
        int[] rgb = source.getRGB(0, 0, w, h, null, 0, w);
        int[] lum = new int[rgb.length];
        for (int i = 0; i < rgb.length; i++) {
            int p = rgb[i];
            lum[i] = (299 * ((p >> 16) & 0xff) + 587 * ((p >> 8) & 0xff) + 114 * (p & 0xff)) / 1000;
        }
        int[] sorted = lum.clone();
        Arrays.sort(sorted);
        int paper = sorted[(int) (sorted.length * 0.80)];
        int paperCutoff = Math.max(160, paper - 25);
        int inkFloor = Math.max(20, sorted[(int) (sorted.length * 0.05)]);

        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        int[] cleaned = new int[rgb.length];
        for (int i = 0; i < rgb.length; i++) {
            if (lum[i] >= paperCutoff) {
                cleaned[i] = 0xFFFFFF;
                continue;
            }
            float t = Math.clamp((float) (lum[i] - inkFloor) / Math.max(1, paperCutoff - inkFloor), 0f, 1f);
            float factor = t * t;
            int p = rgb[i];
            int r = Math.clamp((int) (((p >> 16) & 0xff) * factor), 0, 255);
            int gr = Math.clamp((int) (((p >> 8) & 0xff) * factor), 0, 255);
            int b = Math.clamp((int) ((p & 0xff) * factor), 0, 255);
            cleaned[i] = (r << 16) | (gr << 8) | b;
        }
        out.setRGB(0, 0, w, h, cleaned, 0, w);
        return sharpen(out);
    }

    /** A light 3x3 sharpening (the weights add up to 1, so white stays white): crisper letters and vertices. */
    private static BufferedImage sharpen(BufferedImage image) {
        if (image.getWidth() < 5 || image.getHeight() < 5) {
            return image;
        }
        float[] kernel = {
                0f, -0.25f, 0f,
                -0.25f, 2f, -0.25f,
                0f, -0.25f, 0f,
        };
        BufferedImage dest = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        return new ConvolveOp(new Kernel(3, 3, kernel), ConvolveOp.EDGE_NO_OP, null).filter(image, dest);
    }

    private static byte[] png(BufferedImage image) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    private static byte[] jpeg(BufferedImage image) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(stream);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(JPEG_QUALITY);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }
}
