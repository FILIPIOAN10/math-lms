package ro.mathlms.gradebook;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.StudentRow;
import ro.mathlms.gradebook.ClassGradebookService.TestColumn;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/**
 * The gradebook as a PDF to print or hand in: A4 landscape, the class and the period on top, the table (students down,
 * tests across with their dates, each student's average, each test's average at the bottom), the day it was made in
 * the footer, more pages when the class is long (the header repeated). DejaVu Sans is embedded, so ă, â, î, ș, ț
 * print as they are on any computer. Titles too long for their column are shortened with "…".
 */
public final class GradebookPdfWriter {

    private static final float MARGIN = 36;
    private static final float ROW = 18;
    private static final float NAME_WIDTH = 170;
    private static final float AVERAGE_WIDTH = 56;
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM");
    private static final DateTimeFormatter MADE = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");

    private GradebookPdfWriter() {
    }

    public static byte[] write(Gradebook book, String periodLabel, LocalDateTime madeAt) {
        try (PDDocument doc = new PDDocument()) {
            PDFont regular = font(doc, "/fonts/DejaVuSans.ttf");
            PDFont bold = font(doc, "/fonts/DejaVuSans-Bold.ttf");
            PDRectangle size = new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth());

            int tests = book.tests().size();
            float tableWidth = size.getWidth() - 2 * MARGIN;
            float testWidth = tests == 0 ? 0 : Math.max(34, (tableWidth - NAME_WIDTH - AVERAGE_WIDTH) / tests);
            float fontSize = testWidth < 50 ? 7 : 9;

            List<List<String>> body = new ArrayList<>();
            for (StudentRow student : book.students()) {
                List<String> cells = new ArrayList<>();
                cells.add(student.fullName());
                student.grades().forEach(g -> cells.add(grade(g)));
                cells.add(grade(ClassGradebookService.studentAverage(student)));
                body.add(cells);
            }
            List<String> averages = new ArrayList<>();
            averages.add("Media testului");
            for (int i = 0; i < tests; i++) {
                averages.add(grade(ClassGradebookService.testAverage(book, i)));
            }
            averages.add("");

            int rowsPerPage = (int) ((size.getHeight() - 2 * MARGIN - 70) / ROW) - 1;
            int index = 0;
            int pageNumber = 1;
            do {
                PDPage page = new PDPage(size);
                doc.addPage(page);
                try (PDPageContentStream out = new PDPageContentStream(doc, page)) {
                    float y = size.getHeight() - MARGIN;
                    text(out, bold, 15, MARGIN, y - 12, book.className());
                    text(out, regular, 10, MARGIN, y - 28, periodLabel);
                    y -= 52;
                    // header
                    List<String> header = new ArrayList<>();
                    header.add("Elev");
                    for (TestColumn test : book.tests()) {
                        header.add(test.date() == null ? test.title() : test.title() + " " + DAY.format(test.date()));
                    }
                    header.add("Media");
                    y = drawRow(out, bold, fontSize, header, y, testWidth, true);
                    int end = Math.min(body.size(), index + rowsPerPage);
                    for (; index < end; index++) {
                        y = drawRow(out, regular, fontSize, body.get(index), y, testWidth, false);
                    }
                    if (index >= body.size()) {
                        drawRow(out, bold, fontSize, averages, y, testWidth, true);
                    }
                    text(out, regular, 8, MARGIN, MARGIN - 14,
                            "Generat din Math LMS la " + MADE.format(madeAt) + " · pagina " + pageNumber++);
                }
            } while (index < body.size());

            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            doc.save(bytes);
            return bytes.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** One table row: the cells left to right, a thin line under it (a thicker one under the header). */
    private static float drawRow(PDPageContentStream out, PDFont font, float size, List<String> cells, float y,
                                 float testWidth, boolean strong) throws IOException {
        float x = MARGIN;
        for (int i = 0; i < cells.size(); i++) {
            float width = i == 0 ? NAME_WIDTH : i == cells.size() - 1 ? AVERAGE_WIDTH : testWidth;
            String fitted = fit(font, size, cells.get(i), width - 4);
            float tx = i == 0 ? x + 2 : x + width - 2 - font.getStringWidth(fitted) / 1000 * size; // numbers right-aligned
            text(out, font, size, tx, y - ROW + 5, fitted);
            x += width;
        }
        out.setLineWidth(strong ? 0.8f : 0.3f);
        out.moveTo(MARGIN, y - ROW);
        out.lineTo(x, y - ROW);
        out.stroke();
        return y - ROW;
    }

    private static void text(PDPageContentStream out, PDFont font, float size, float x, float y, String value)
            throws IOException {
        out.beginText();
        out.setFont(font, size);
        out.newLineAtOffset(x, y);
        out.showText(value);
        out.endText();
    }

    /** The text, shortened with "…" until it fits {@code width} points. */
    static String fit(PDFont font, float size, String value, float width) throws IOException {
        String clean = value.replaceAll("\\s+", " ");
        if (font.getStringWidth(clean) / 1000 * size <= width) {
            return clean;
        }
        String cut = clean;
        while (!cut.isEmpty() && font.getStringWidth(cut + "…") / 1000 * size > width) {
            cut = cut.substring(0, cut.length() - 1);
        }
        return cut.stripTrailing() + "…";
    }

    private static String grade(BigDecimal grade) {
        return grade == null ? "" : ClassGradebookService.formatGrade(grade);
    }

    private static PDFont font(PDDocument doc, String resource) throws IOException {
        try (InputStream in = GradebookPdfWriter.class.getResourceAsStream(resource)) {
            if (in == null) {
                throw new IOException("Missing font " + resource);
            }
            return PDType0Font.load(doc, in, true);
        }
    }
}
