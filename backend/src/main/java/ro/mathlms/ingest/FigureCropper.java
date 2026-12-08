package ro.mathlms.ingest;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.awt.image.ConvolveOp;
import java.awt.image.Kernel;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayDeque;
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
        BufferedImage clean = enhance(enlargeIfSmall(figure));
        byte[] png = png(clean);
        return png.length <= MAX_PNG_BYTES ? png : jpeg(clean);
    }

    /**
     * The paper white, the ink darker. The paper is measured locally, not once for the whole cut: a photo's paper is
     * brighter in one corner than in another, and where the page curves into the spine it is a grey band - one paper
     * level for the whole cut turned that band into black specks. So each pixel is compared with the paper around it
     * ({@link #paperAround}): within 12% of it, it becomes white; what is darker is scaled down on a curve from the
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
        float[] paper = paperAround(lum, w, h);
        float[] ratio = new float[lum.length];
        for (int i = 0; i < lum.length; i++) {
            ratio[i] = lum[i] / paper[i];
        }
        float[] sorted = ratio.clone();
        Arrays.sort(sorted);
        float inkFloor = Math.min(0.5f, sorted[(int) (sorted.length * 0.05)]);

        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        int[] cleaned = new int[rgb.length];
        for (int i = 0; i < rgb.length; i++) {
            if (ratio[i] >= PAPER_SHARE) {
                cleaned[i] = 0xFFFFFF;
                continue;
            }
            float t = Math.clamp((ratio[i] - inkFloor) / (PAPER_SHARE - inkFloor), 0f, 1f);
            // the colour as it would be on white paper, then darkened on the curve
            float factor = t * t * 255f / paper[i];
            int p = rgb[i];
            int r = Math.clamp((int) (((p >> 16) & 0xff) * factor), 0, 255);
            int gr = Math.clamp((int) (((p >> 8) & 0xff) * factor), 0, 255);
            int b = Math.clamp((int) ((p & 0xff) * factor), 0, 255);
            cleaned[i] = (r << 16) | (gr << 8) | b;
        }
        out.setRGB(0, 0, w, h, cleaned, 0, w);
        return sharpen(out);
    }

    /** A pixel at least this share of the paper around it is paper. */
    private static final float PAPER_SHARE = 0.88f;
    /** The paper is measured in square cells about this share of the cut's longer side. */
    private static final double PAPER_CELL = 1 / 24.0;
    /** A cell under this share of the whole cut's paper is dark: shadow, or ink all over. */
    private static final double DARK_CELL = 0.85;

    /**
     * The brightness of the paper around each pixel. In each cell the 75th percentile of brightness is its paper - a
     * line or a letter covers only part of a cell. A dark cell is paper in shadow only when the dark reaches the edge of
     * the cut, as the spine's shadow or the desk past the page do; a dark cell inside (a shaded rhombus, a grey area)
     * is ink all over, so it takes the paper of the cells around it and stays as dark as it is printed. Each cell's value
     * belongs to its centre and is spread over the pixels bilinearly: no cell edge shows, and a shadow that darkens
     * steadily is followed closely.
     */
    static float[] paperAround(int[] lum, int w, int h) {
        int cell = Math.max(12, (int) Math.round(Math.max(w, h) * PAPER_CELL));
        int gw = (w + cell - 1) / cell;
        int gh = (h + cell - 1) / cell;
        int[] sorted = lum.clone();
        Arrays.sort(sorted);
        int overall = Math.max(1, sorted[(int) (sorted.length * 0.80)]);

        float[] level = new float[gw * gh];
        boolean[] known = new boolean[gw * gh];
        int[] histogram = new int[256];
        for (int gy = 0; gy < gh; gy++) {
            for (int gx = 0; gx < gw; gx++) {
                Arrays.fill(histogram, 0);
                int count = 0;
                for (int y = gy * cell; y < Math.min(h, (gy + 1) * cell); y++) {
                    for (int x = gx * cell; x < Math.min(w, (gx + 1) * cell); x++) {
                        histogram[lum[y * w + x]]++;
                        count++;
                    }
                }
                int seen = 0;
                int p75 = 255;
                for (int v = 0; v < 256; v++) {
                    seen += histogram[v];
                    if (seen * 4 >= count * 3) {
                        p75 = v;
                        break;
                    }
                }
                level[gy * gw + gx] = p75;
            }
        }
        boolean[] dark = new boolean[level.length];
        for (int i = 0; i < level.length; i++) {
            dark[i] = level[i] < overall * DARK_CELL;
        }
        boolean[] shadow = reachingTheEdge(dark, gw, gh);
        for (int i = 0; i < level.length; i++) {
            known[i] = !dark[i] || shadow[i];
        }
        fillFromNeighbours(level, known, gw, gh, overall);

        float[] smooth = level;
        float[] paper = new float[w * h];
        for (int y = 0; y < h; y++) {
            float fy = Math.clamp((y + 0.5f) / cell - 0.5f, 0f, gh - 1f);
            int y0 = (int) fy;
            int y1 = Math.min(gh - 1, y0 + 1);
            float ty = fy - y0;
            for (int x = 0; x < w; x++) {
                float fx = Math.clamp((x + 0.5f) / cell - 0.5f, 0f, gw - 1f);
                int x0 = (int) fx;
                int x1 = Math.min(gw - 1, x0 + 1);
                float tx = fx - x0;
                float top = smooth[y0 * gw + x0] * (1 - tx) + smooth[y0 * gw + x1] * tx;
                float bottom = smooth[y1 * gw + x0] * (1 - tx) + smooth[y1 * gw + x1] * tx;
                paper[y * w + x] = Math.max(1f, top * (1 - ty) + bottom * ty);
            }
        }
        return paper;
    }

    /** The {@code dark} cells joined, through dark cells, to the edge of the grid. */
    private static boolean[] reachingTheEdge(boolean[] dark, int gw, int gh) {
        boolean[] out = new boolean[dark.length];
        ArrayDeque<Integer> queue = new ArrayDeque<>();
        for (int gy = 0; gy < gh; gy++) {
            for (int gx = 0; gx < gw; gx++) {
                int i = gy * gw + gx;
                if (dark[i] && (gx == 0 || gy == 0 || gx == gw - 1 || gy == gh - 1)) {
                    out[i] = true;
                    queue.add(i);
                }
            }
        }
        while (!queue.isEmpty()) {
            int i = queue.poll();
            int gx = i % gw;
            int gy = i / gw;
            int[][] steps = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
            for (int[] step : steps) {
                int x = gx + step[0];
                int y = gy + step[1];
                if (x >= 0 && y >= 0 && x < gw && y < gh && dark[y * gw + x] && !out[y * gw + x]) {
                    out[y * gw + x] = true;
                    queue.add(y * gw + x);
                }
            }
        }
        return out;
    }

    /** Cells of unknown paper take the average of their known neighbours, ring by ring; none known at all: {@code overall}. */
    private static void fillFromNeighbours(float[] level, boolean[] known, int gw, int gh, int overall) {
        boolean any = false;
        for (boolean k : known) {
            any |= k;
        }
        if (!any) {
            Arrays.fill(level, overall);
            return;
        }
        boolean missing = true;
        while (missing) {
            missing = false;
            boolean[] next = known.clone();
            for (int gy = 0; gy < gh; gy++) {
                for (int gx = 0; gx < gw; gx++) {
                    int i = gy * gw + gx;
                    if (known[i]) {
                        continue;
                    }
                    float sum = 0;
                    int n = 0;
                    for (int dy = -1; dy <= 1; dy++) {
                        for (int dx = -1; dx <= 1; dx++) {
                            int x = gx + dx;
                            int y = gy + dy;
                            if (x >= 0 && y >= 0 && x < gw && y < gh && known[y * gw + x]) {
                                sum += level[y * gw + x];
                                n++;
                            }
                        }
                    }
                    if (n > 0) {
                        level[i] = sum / n;
                        next[i] = true;
                    } else {
                        missing = true;
                    }
                }
            }
            System.arraycopy(next, 0, known, 0, known.length);
        }
    }

    /** A cut whose longer side is under this many pixels is enlarged before cleaning. */
    static final int SMALL_SIDE = 400;
    /** ...towards this longer side, at most {@link #MAX_ENLARGE} times. */
    private static final int ENLARGED_SIDE = 800;
    private static final double MAX_ENLARGE = 3.0;

    /**
     * A figure from a small page (a PDF drawn at a low size, a far-off photo) has letters a few pixels tall: darkened and
     * sharpened as they are, they run together into blots. Enlarged smoothly first, the cleaning has room to keep them
     * apart. It adds no detail, only room.
     */
    static BufferedImage enlargeIfSmall(BufferedImage image) {
        int longer = Math.max(image.getWidth(), image.getHeight());
        if (longer >= SMALL_SIDE) {
            return image;
        }
        double scale = Math.min(MAX_ENLARGE, (double) ENLARGED_SIDE / longer);
        int w = (int) Math.round(image.getWidth() * scale);
        int h = (int) Math.round(image.getHeight() * scale);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.drawImage(image, 0, 0, w, h, null);
        g.dispose();
        return out;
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

    /** The page kept with a figure ({@code bytes}, a JPEG) and where the cut sits on it ({@code box}). */
    record Region(byte[] bytes, List<Integer> box) {
    }

    /**
     * The whole page the figure was cut from, as it is - not cleaned, so cutting it again later starts from the photo -
     * and the cut on it. The whole page, not a strip around the cut: the AI's box can be far off (two letters of a
     * segment A-B-M-C-D), and in the test editor the teacher must be able to reach any part of the drawing. A JPEG page
     * is kept byte for byte; anything else is saved as a JPEG.
     */
    static Region region(byte[] page, List<Integer> box) throws IOException {
        List<Integer> clamped = box.stream().map(v -> Math.clamp(v, 0, 1000)).toList();
        boolean jpeg = page.length > 2 && (page[0] & 0xFF) == 0xFF && (page[1] & 0xFF) == 0xD8;
        if (jpeg && ImageIO.read(new ByteArrayInputStream(page)) != null) {
            return new Region(page, clamped);
        }
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(page));
        if (image == null) {
            throw new IOException("not an image ImageIO can read");
        }
        BufferedImage flat = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = flat.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, flat.getWidth(), flat.getHeight());
        g.drawImage(image, 0, 0, null);
        g.dispose();
        return new Region(jpeg(flat), clamped);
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
