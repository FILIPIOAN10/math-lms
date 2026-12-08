package ro.mathlms.ingest;

import org.apache.pdfbox.contentstream.PDFGraphicsStreamEngine;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.PDImage;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.apache.pdfbox.util.Matrix;

import java.awt.geom.Point2D;
import java.io.IOException;
import java.io.StringWriter;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * What a born-digital PDF says about itself: its text as positioned lines, and where it draws (figures, tables,
 * fraction bars). All coordinates are PDF points from the top-left of the page's crop box. Empty when the PDF is a scan
 * (too little text), has rotated pages, or its text cannot be trusted at all.
 */
final class PdfTextLayer {

    private PdfTextLayer() {
    }

    /**
     * One printed line. {@code suspicious}: a glyph from a maths or symbol font, a private-use or unmapped character,
     * or a glyph much smaller than the line (an exponent, an index) - formulas the text layer does not carry faithfully.
     */
    record Line(int page, float x0, float x1, float top, float bottom, String text, boolean suspicious) {

        float height() {
            return bottom - top;
        }

        float centerX() {
            return (x0 + x1) / 2;
        }

        float centerY() {
            return (top + bottom) / 2;
        }
    }

    /** Something drawn: a path that is stroked or filled, or an image. */
    record Box(int page, float x0, float y0, float x1, float y1) {

        float width() {
            return x1 - x0;
        }

        float height() {
            return y1 - y0;
        }

        Box union(Box o) {
            return new Box(page, Math.min(x0, o.x0), Math.min(y0, o.y0), Math.max(x1, o.x1), Math.max(y1, o.y1));
        }

        Box grow(float by) {
            return new Box(page, x0 - by, y0 - by, x1 + by, y1 + by);
        }

        boolean intersects(Box o) {
            return page == o.page && x0 <= o.x1 && o.x0 <= x1 && y0 <= o.y1 && o.y0 <= y1;
        }

        boolean contains(float x, float y) {
            return x >= x0 && x <= x1 && y >= y0 && y <= y1;
        }
    }

    record Layer(List<Line> lines, List<Box> drawings, List<float[]> pageSizes) {

        int pageCount() {
            return pageSizes.size();
        }
    }

    /** Fewer characters than this per page on average = a scan or an image-only page: the AI reads it. */
    static final int MIN_CHARS_PER_PAGE = 200;
    private static final Pattern MATH_FONT =
            Pattern.compile("(?i)symbol|mt ?extra|cambria ?math|math|euclid|mtsy|cmsy|cmex|cmmi|wingding|stix");

    static Optional<Layer> read(PDDocument document) throws IOException {
        int pages = document.getNumberOfPages();
        List<float[]> sizes = new ArrayList<>();
        List<Box> drawings = new ArrayList<>();
        for (int i = 0; i < pages; i++) {
            PDPage page = document.getPage(i);
            if (page.getRotation() % 360 != 0) {
                return Optional.empty();
            }
            PDRectangle crop = page.getCropBox();
            sizes.add(new float[]{crop.getWidth(), crop.getHeight()});
            Drawings engine = new Drawings(page, i + 1);
            engine.processPage(page);
            drawings.addAll(engine.boxes);
        }
        Lines stripper = new Lines();
        stripper.setSortByPosition(true);
        stripper.writeText(document, new StringWriter());
        int chars = stripper.lines.stream().mapToInt(l -> l.text().length()).sum();
        if (pages == 0 || chars < MIN_CHARS_PER_PAGE * pages) {
            return Optional.empty();
        }
        return Optional.of(new Layer(List.copyOf(stripper.lines), List.copyOf(drawings), List.copyOf(sizes)));
    }

    /**
     * Collects the words PDFBox puts on one visual line into {@link Line}s. A word far to the right after a wide gap
     * (a figure's label on the same baseline as the statement) starts a line of its own, so it can be told apart.
     */
    private static final class Lines extends PDFTextStripper {

        private record Word(String text, List<TextPosition> glyphs) {
        }

        final List<Line> lines = new ArrayList<>();
        private final List<Word> words = new ArrayList<>();

        Lines() throws IOException {
            super();
        }

        @Override
        protected void writeString(String string, List<TextPosition> positions) {
            if (!positions.isEmpty()) {
                words.add(new Word(string, List.copyOf(positions)));
            }
        }

        @Override
        protected void writeWordSeparator() {
        }

        @Override
        protected void writeLineSeparator() {
            flush();
        }

        @Override
        protected void endPage(PDPage page) throws IOException {
            flush();
            super.endPage(page);
        }

        private void flush() {
            if (words.isEmpty()) {
                return;
            }
            float pageWidth = getCurrentPage().getCropBox().getWidth();
            List<Word> segment = new ArrayList<>();
            float previousEnd = Float.NaN;
            for (Word w : words) {
                TextPosition first = w.glyphs().getFirst();
                float start = first.getXDirAdj();
                float size = Math.max(4, first.getHeightDir());
                boolean farRight = start > 0.55f * pageWidth && !Float.isNaN(previousEnd) && start - previousEnd > 4 * size;
                if (farRight && !segment.isEmpty()) {
                    emit(segment);
                    segment = new ArrayList<>();
                }
                segment.add(w);
                TextPosition last = w.glyphs().getLast();
                previousEnd = last.getXDirAdj() + last.getWidthDirAdj();
            }
            emit(segment);
            words.clear();
        }

        private void emit(List<Word> segment) {
            List<TextPosition> glyphs = new ArrayList<>();
            StringBuilder text = new StringBuilder();
            for (Word w : segment) {
                if (!text.isEmpty()) {
                    text.append(' ');
                }
                text.append(w.text());
                glyphs.addAll(w.glyphs());
            }
            String line = text.toString().strip();
            if (line.isEmpty()) {
                return;
            }
            float x0 = Float.MAX_VALUE, x1 = -Float.MAX_VALUE, top = Float.MAX_VALUE, bottom = -Float.MAX_VALUE;
            float largest = 0;
            for (TextPosition g : glyphs) {
                largest = Math.max(largest, g.getHeightDir());
            }
            boolean suspicious = false;
            for (TextPosition g : glyphs) {
                x0 = Math.min(x0, g.getXDirAdj());
                x1 = Math.max(x1, g.getXDirAdj() + g.getWidthDirAdj());
                top = Math.min(top, g.getYDirAdj() - g.getHeightDir());
                bottom = Math.max(bottom, g.getYDirAdj());
                String unicode = g.getUnicode();
                String font = g.getFont() == null ? null : g.getFont().getName();
                if (font != null && MATH_FONT.matcher(font).find()) {
                    suspicious = true;
                }
                if (unicode == null || unicode.isEmpty() || unicode.codePoints().anyMatch(PdfTextLayer::unmapped)) {
                    suspicious = true;
                }
                boolean visible = unicode != null && !unicode.isBlank();
                if (visible && largest > 0 && g.getHeightDir() < 0.72f * largest) {
                    suspicious = true; // an exponent or an index printed smaller
                }
            }
            lines.add(new Line(getCurrentPageNo(), x0, x1, top, bottom, line, suspicious));
        }
    }

    private static boolean unmapped(int c) {
        return (c >= 0xE000 && c <= 0xF8FF) || c == 0xFFFD || (c < 0x20 && c != '\t');
    }

    /** The bounding box of every stroked or filled path and every image on one page. */
    private static final class Drawings extends PDFGraphicsStreamEngine {

        final List<Box> boxes = new ArrayList<>();
        private final int number;
        private final PDRectangle crop;
        private float px0 = Float.MAX_VALUE, py0 = Float.MAX_VALUE, px1 = -Float.MAX_VALUE, py1 = -Float.MAX_VALUE;
        private final Point2D.Float current = new Point2D.Float();

        Drawings(PDPage page, int number) {
            super(page);
            this.number = number;
            this.crop = page.getCropBox();
        }

        private void extend(double x, double y) {
            px0 = Math.min(px0, (float) x);
            py0 = Math.min(py0, (float) y);
            px1 = Math.max(px1, (float) x);
            py1 = Math.max(py1, (float) y);
        }

        private void reset() {
            px0 = py0 = Float.MAX_VALUE;
            px1 = py1 = -Float.MAX_VALUE;
        }

        /** PDF user space (origin bottom-left) to the crop box from its top-left. */
        private void keep(float x0, float y0, float x1, float y1) {
            if (x0 > x1 || y0 > y1) {
                return;
            }
            float left = crop.getLowerLeftX(), topY = crop.getUpperRightY();
            boxes.add(new Box(number, x0 - left, topY - y1, x1 - left, topY - y0));
        }

        @Override
        public void appendRectangle(Point2D p0, Point2D p1, Point2D p2, Point2D p3) {
            for (Point2D p : List.of(p0, p1, p2, p3)) {
                extend(p.getX(), p.getY());
            }
            current.setLocation(p0);
        }

        @Override
        public void drawImage(PDImage pdImage) {
            Matrix ctm = getGraphicsState().getCurrentTransformationMatrix();
            float ix0 = Float.MAX_VALUE, iy0 = Float.MAX_VALUE, ix1 = -Float.MAX_VALUE, iy1 = -Float.MAX_VALUE;
            for (float[] corner : new float[][]{{0, 0}, {1, 0}, {0, 1}, {1, 1}}) {
                Point2D.Float p = ctm.transformPoint(corner[0], corner[1]);
                ix0 = Math.min(ix0, p.x);
                iy0 = Math.min(iy0, p.y);
                ix1 = Math.max(ix1, p.x);
                iy1 = Math.max(iy1, p.y);
            }
            keep(ix0, iy0, ix1, iy1);
        }

        @Override
        public void clip(int windingRule) {
            // a clip is not drawn; the path that set it is dropped at endPath
        }

        @Override
        public void moveTo(float x, float y) {
            extend(x, y);
            current.setLocation(x, y);
        }

        @Override
        public void lineTo(float x, float y) {
            extend(x, y);
            current.setLocation(x, y);
        }

        @Override
        public void curveTo(float x1, float y1, float x2, float y2, float x3, float y3) {
            extend(x1, y1);
            extend(x2, y2);
            extend(x3, y3);
            current.setLocation(x3, y3);
        }

        @Override
        public Point2D getCurrentPoint() {
            return current;
        }

        @Override
        public void closePath() {
        }

        @Override
        public void endPath() {
            reset();
        }

        @Override
        public void strokePath() {
            keep(px0, py0, px1, py1);
            reset();
        }

        @Override
        public void fillPath(int windingRule) {
            keep(px0, py0, px1, py1);
            reset();
        }

        @Override
        public void fillAndStrokePath(int windingRule) {
            keep(px0, py0, px1, py1);
            reset();
        }

        @Override
        public void shadingFill(COSName shadingName) {
        }
    }
}
