package ro.mathlms.ingest;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.junit.jupiter.api.Test;
import ro.mathlms.quiz.QuizItemType;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/** A born-digital EN paper, written with PDFBox, read back from its text layer with no AI. */
class EnPaperParserTest {

    private static final float H = PDRectangle.A4.getHeight();

    /** One line of text at (x, y from the top), in {@code size} points. */
    private record Text(float x, float y, String text, float size) {
        Text(float x, float y, String text) {
            this(x, y, text, 11);
        }
    }

    private record Page(List<Text> texts, boolean triangle, boolean fractionBar) {
    }

    private static byte[] pdf(Page... pages) throws IOException {
        try (PDDocument doc = new PDDocument(); InputStream ttf = EnPaperParserTest.class.getResourceAsStream("/fonts/DejaVuSans.ttf")) {
            PDType0Font font = PDType0Font.load(doc, ttf);
            for (Page p : pages) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    for (Text t : p.texts()) {
                        cs.beginText();
                        cs.setFont(font, t.size());
                        cs.newLineAtOffset(t.x(), H - t.y());
                        cs.showText(t.text());
                        cs.endText();
                    }
                    if (p.triangle()) { // a triangle at x 400-520, y 275-350 from the top
                        cs.moveTo(400, H - 350);
                        cs.lineTo(520, H - 350);
                        cs.lineTo(460, H - 275);
                        cs.closePath();
                        cs.stroke();
                    }
                    if (p.fractionBar()) { // a drawn fraction bar under the first question's formula
                        cs.moveTo(250, H - 136);
                        cs.lineTo(265, H - 136);
                        cs.stroke();
                    }
                }
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            return out.toByteArray();
        }
    }

    private static Page firstPage(boolean fractionBar, String secondOptions) {
        return new Page(List.of(
                new Text(60, 40, "Ministerul Educației și Cercetării"),
                new Text(60, 60, "Evaluarea Națională pentru absolvenții clasei a VIII-a"),
                new Text(60, 110, "SUBIECTUL I – Încercuiește litera corespunzătoare răspunsului corect. (30 de puncte)"),
                new Text(40, 140, "5p 1. Rezultatul calculului 2 + 3 · 4 este egal cu:"),
                new Text(60, 160, "a) 20      b) 14      c) 24      d) 9"),
                new Text(40, 190, "5p 2. Dacă x = 3, atunci 2x − 1 este egal cu:"),
                new Text(60, 210, secondOptions),
                new Text(60, 250, "SUBIECTUL al II-lea – Încercuiește litera corespunzătoare răspunsului corect. (30 de puncte)"),
                new Text(40, 290, "5p 1. În figura alăturată, triunghiul ABC are AB = 6 cm."),
                new Text(60, 310, "Perimetrul triunghiului echilateral ABC este:"),
                new Text(60, 330, "a) 18 cm      b) 12 cm      c) 20 cm      d) 24 cm"),
                new Text(455, 270, "A"),
                new Text(390, 362, "B"),
                new Text(522, 362, "C"),
                new Text(60, 820, "Probă scrisă la matematică      Pagina 1 din 2")),
                true, fractionBar);
    }

    private static Page secondPage() {
        return new Page(List.of(
                new Text(60, 80, "SUBIECTUL al III-lea – Scrie rezolvările complete. (30 de puncte)"),
                new Text(40, 110, "1. Un cub are muchia de 4 cm și toate fețele vopsite în albastru deschis."),
                new Text(40, 130, "(2p) a) Calculează aria totală a cubului, exprimată în centimetri pătrați."),
                new Text(40, 150, "(3p) b) Arată că volumul cubului este egal cu 64 de centimetri cubi."),
                new Text(60, 820, "Probă scrisă la matematică      Pagina 2 din 2")),
                false, false);
    }

    private static EnPaperParser.Parsed parse(byte[] pdf) throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            Optional<PdfTextLayer.Layer> layer = PdfTextLayer.read(doc);
            assertThat(layer).as("text layer").isPresent();
            return EnPaperParser.parse(layer.get());
        }
    }

    @Test
    void aCleanPaperIsReadWithoutTheAi() throws IOException {
        EnPaperParser.Parsed parsed = parse(pdf(firstPage(false, "a) 5      b) 6      c) 7      d) 4"), secondPage()));

        assertThat(parsed.allSafe()).as(parsed.summary()).isTrue();
        List<ExtractedItem> items = parsed.items();
        assertThat(items).hasSize(4);

        ExtractedItem first = items.get(0);
        assertThat(first.section()).isEqualTo("SUBIECTUL I");
        assertThat(first.type()).isEqualTo(QuizItemType.SINGLE_CHOICE);
        assertThat(first.statement()).isEqualTo("Rezultatul calculului $2 + 3 \\cdot 4$ este egal cu:");
        assertThat(first.options()).containsExactly("20", "14", "24", "9");
        assertThat(first.points()).isEqualTo(5);
        assertThat(first.hasFigure()).isFalse();

        assertThat(items.get(1).statement()).isEqualTo("Dacă $x = 3$, atunci $2x - 1$ este egal cu:");

        ExtractedItem geometry = items.get(2);
        assertThat(geometry.section()).isEqualTo("SUBIECTUL al II-lea");
        assertThat(geometry.statement()).isEqualTo(
                "În figura alăturată, triunghiul ABC are $AB = 6$ cm. Perimetrul triunghiului echilateral ABC este:");
        assertThat(geometry.hasFigure()).isTrue();
        assertThat(geometry.figurePage()).isEqualTo(1);
        // x 390-530 of 595 pt, y 260-365 of 842 pt, labels included
        List<Integer> box = geometry.figureBox();
        assertThat(box.get(1)).isBetween(640, 670);
        assertThat(box.get(3)).isBetween(880, 900);
        assertThat(box.get(0)).isBetween(300, 325);
        assertThat(box.get(2)).isBetween(420, 440);

        ExtractedItem problem = items.get(3);
        assertThat(problem.section()).isEqualTo("SUBIECTUL al III-lea");
        assertThat(problem.page()).isEqualTo(2);
        assertThat(problem.type()).isEqualTo(QuizItemType.OPEN);
        assertThat(problem.parts()).extracting(ExtractedItem.Part::points).containsExactly(2, 3);
        assertThat(problem.parts().get(0).statement()).startsWith("Calculează aria totală");
        assertThat(problem.points()).isEqualTo(5);
    }

    @Test
    void aGrilaWithoutItsFourOptionsGoesToTheAi() throws IOException {
        EnPaperParser.Parsed parsed = parse(pdf(firstPage(false, "a) 5      b) 6      c) 7"), secondPage()));

        assertThat(parsed.allSafe()).isFalse();
        assertThat(parsed.problems().get(1)).anyMatch(p -> p.contains("a), b), c), d)"));
        assertThat(parsed.problems().get(0)).isEmpty();
    }

    @Test
    void aDrawnFractionBarMarksItsLineAsAFormulaTheTextCannotHold() throws IOException {
        EnPaperParser.Parsed parsed = parse(pdf(firstPage(true, "a) 5      b) 6      c) 7      d) 4"), secondPage()));

        assertThat(parsed.allSafe()).isFalse();
        assertThat(parsed.problems().get(0)).anyMatch(p -> p.contains("fracții"));
    }

    @Test
    void anExponentPrintedSmallerIsNotTrusted() throws IOException {
        Page page = new Page(List.of(
                new Text(60, 110, "SUBIECTUL I – Încercuiește litera corespunzătoare răspunsului corect. (30 de puncte)"),
                new Text(40, 140, "5p 1. Rezultatul calculului 2 + 3 este egal cu numărul natural din lista:"),
                new Text(318, 135, "2", 7),
                new Text(60, 160, "a) 20      b) 14      c) 24      d) 9"),
                new Text(40, 190, "5p 2. Cel mai mic număr natural de două cifre distincte este egal cu:"),
                new Text(60, 210, "a) 10      b) 11      c) 12      d) 98")),
                false, false);

        EnPaperParser.Parsed parsed = parse(pdf(page));

        assertThat(parsed.problems().get(0)).isNotEmpty();
        assertThat(parsed.allSafe()).isFalse();
    }

    @Test
    void aScanHasNoTextLayer() throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdf(new Page(List.of(new Text(60, 60, "Pagina 1")), true, false)))) {
            assertThat(PdfTextLayer.read(doc)).isEmpty();
        }
    }
}
