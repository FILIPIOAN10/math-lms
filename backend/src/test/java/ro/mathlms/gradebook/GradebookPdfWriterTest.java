package ro.mathlms.gradebook;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.StudentRow;
import ro.mathlms.gradebook.ClassGradebookService.TestColumn;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class GradebookPdfWriterTest {

    private static final LocalDateTime MADE = LocalDateTime.of(2026, 12, 21, 9, 5);

    private static BigDecimal g(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    private static StudentRow student(long id, String name, String... grades) {
        return new StudentRow(id, name, Arrays.stream(grades).map(GradebookPdfWriterTest::g).toList());
    }

    private static String textOf(byte[] pdf) throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    private static int pages(byte[] pdf) throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return doc.getNumberOfPages();
        }
    }

    @Test
    void headerRowsAndAveragesWithRomanianLetters() throws IOException {
        Gradebook book = new Gradebook("Clasa a 8-a Ș",
                List.of(new TestColumn(1L, "Fracții", 10, LocalDate.of(2026, 10, 5)), new TestColumn(2L, "Ecuații", 10)),
                List.of(student(1, "Ștefănescu Ioana", "8.50", "9"), student(2, "Țurcanu Andrei", "7", null)));

        byte[] pdf = GradebookPdfWriter.write(book, "Semestrul I · 2026–2027", MADE);
        String text = textOf(pdf);

        assertThat(new String(pdf, 0, 5)).isEqualTo("%PDF-");
        assertThat(text).contains("Clasa a 8-a Ș", "Semestrul I · 2026–2027");
        assertThat(text).contains("Elev", "Fracții 05.10", "Ecuații", "Media");
        assertThat(text).contains("Ștefănescu Ioana", "Țurcanu Andrei");
        assertThat(text).contains("8,5", "8,75"); // a grade and Ioana's average, with a comma
        assertThat(text).contains("Media testului", "7,75"); // Fracții: (8.5 + 7) / 2
        assertThat(text).contains("Generat din Math LMS la 21.12.2026 09:05 · pagina 1");
        assertThat(pages(pdf)).isEqualTo(1);
    }

    @Test
    void aLongClassGoesOnMorePagesWithTheHeaderRepeatedAndTheAveragesOnlyAtTheEnd() throws IOException {
        List<StudentRow> students = new ArrayList<>();
        for (int i = 1; i <= 60; i++) {
            students.add(student(i, "Elev " + i, "7"));
        }
        Gradebook book = new Gradebook("9B", List.of(new TestColumn(1L, "Test", 10)), students);

        byte[] pdf = GradebookPdfWriter.write(book, "An", MADE);
        String text = textOf(pdf);

        assertThat(pages(pdf)).isGreaterThan(1);
        assertThat(text.split("Media testului", -1)).hasSize(2); // once
        assertThat(text.split("\\bElev\\b(?! \\d)", -1).length - 1).isEqualTo(pages(pdf)); // the header on each page
        assertThat(text).contains("pagina 2", "Elev 60");
    }

    @Test
    void aClassWithNoTestsOrNoStudentsStillMakesAPage() throws IOException {
        byte[] noTests = GradebookPdfWriter.write(new Gradebook("5A", List.of(), List.of(student(1, "Ana"))), "An", MADE);
        byte[] noStudents = GradebookPdfWriter.write(new Gradebook("5A", List.of(new TestColumn(1L, "T", 10)), List.of()), "An", MADE);

        assertThat(textOf(noTests)).contains("Ana");
        assertThat(pages(noStudents)).isEqualTo(1);
        assertThat(textOf(noStudents)).contains("Media testului");
    }

    @Test
    void aTitleTooLongForItsColumnIsShortenedWithAnEllipsis() throws IOException {
        try (PDDocument doc = new PDDocument(); InputStream in = getClass().getResourceAsStream("/fonts/DejaVuSans.ttf")) {
            var font = PDType0Font.load(doc, in, true);
            String fitted = GradebookPdfWriter.fit(font, 9, "Evaluarea   de la sfârșitul semestrului întâi", 60);

            assertThat(fitted).endsWith("…").doesNotContain("  ");
            assertThat(font.getStringWidth(fitted) / 1000 * 9).isLessThanOrEqualTo(60);
            assertThat(GradebookPdfWriter.fit(font, 9, "Scurt", 60)).isEqualTo("Scurt");
        }
    }
}
