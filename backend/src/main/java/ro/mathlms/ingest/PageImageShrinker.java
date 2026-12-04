package ro.mathlms.ingest;

import ro.mathlms.ingest.PageExtractor.PageImage;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

/**
 * Fewer image tokens for the expensive model: a photo whose long edge is over {@code maxSide} is sent scaled down to
 * it, as JPEG. Only the copy sent to the model changes; the stored file is untouched. Uploads are kept at up to
 * {@link ro.mathlms.storage.ImageUploadSanitizer#MAX_SIDE} px, the tutor's transcriber already sends 1800 px.
 */
public final class PageImageShrinker {

    private static final float JPEG_QUALITY = 0.9f;

    private PageImageShrinker() {
    }

    /** {@code image} itself when it is small enough, unreadable, or {@code maxSide <= 0} (off). */
    public static PageImage shrink(PageImage image, int maxSide) throws IOException {
        if (maxSide <= 0) {
            return image;
        }
        BufferedImage source = ImageIO.read(new ByteArrayInputStream(image.bytes()));
        if (source == null || Math.max(source.getWidth(), source.getHeight()) <= maxSide) {
            return image;
        }
        double scale = (double) maxSide / Math.max(source.getWidth(), source.getHeight());
        int width = Math.max(1, (int) Math.round(source.getWidth() * scale));
        int height = Math.max(1, (int) Math.round(source.getHeight() * scale));
        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setColor(Color.WHITE); // transparent PNG areas become paper, not black
            g.fillRect(0, 0, width, height);
            g.drawImage(source, 0, 0, width, height, null);
        } finally {
            g.dispose();
        }
        return new PageImage(jpeg(out), "image/jpeg");
    }

    private static byte[] jpeg(BufferedImage image) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpg").next();
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try (ImageOutputStream output = ImageIO.createImageOutputStream(buffer)) {
            writer.setOutput(output);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(JPEG_QUALITY);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return buffer.toByteArray();
    }
}
