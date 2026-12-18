package ro.mathlms.ingest;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * SHADOW mode (audit L2): a PDF's own text is read after the upload, on one thread of its own, so no request and no
 * database connection waits on PDFBox; when that thread is still busy, the measurement is skipped, not queued up.
 */
class TextLayerShadowTest {

    private final TextLayerShadow shadow = new TextLayerShadow();

    @AfterEach
    void stop() {
        shadow.stop();
    }

    /** A born-digital PDF: each page carries enough text of its own to count as a text layer. */
    private static byte[] textPdf(int pages) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream();
             InputStream ttf = TextLayerShadowTest.class.getResourceAsStream("/fonts/DejaVuSans.ttf")) {
            PDType0Font font = PDType0Font.load(doc, ttf);
            for (int p = 0; p < pages; p++) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    for (int line = 0; line < 8; line++) {
                        cs.beginText();
                        cs.setFont(font, 11);
                        cs.newLineAtOffset(60, 760 - line * 20);
                        cs.showText((line + 1) + ". Calculați suma numerelor naturale de la 1 la " + (10 * (line + 1)) + ".");
                        cs.endText();
                    }
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    @Test
    void readsThePdfAfterwardsOnAThreadOfItsOwn() throws Exception {
        CountDownLatch read = new CountDownLatch(1);
        AtomicReference<String> thread = new AtomicReference<>();
        AtomicReference<Optional<PdfTextLayer.Layer>> layer = new AtomicReference<>();

        boolean queued = shadow.read(textPdf(1), 1, found -> {
            thread.set(Thread.currentThread().getName());
            layer.set(found);
            read.countDown();
        });

        assertThat(queued).isTrue();
        assertThat(read.await(10, TimeUnit.SECONDS)).isTrue();
        assertThat(thread.get()).startsWith("pdf-text-shadow").isNotEqualTo(Thread.currentThread().getName());
        assertThat(layer.get()).isPresent();
    }

    @Test
    void aPdfWithOtherPagesThanTheUploadHasNoTextLayerToMeasure() throws Exception {
        CountDownLatch read = new CountDownLatch(1);
        AtomicReference<Optional<PdfTextLayer.Layer>> layer = new AtomicReference<>();

        shadow.read(textPdf(2), 1, found -> {
            layer.set(found);
            read.countDown();
        });

        assertThat(read.await(10, TimeUnit.SECONDS)).isTrue();
        assertThat(layer.get()).isEmpty();
    }

    @Test
    void aPdfArrivingWhileTheReaderIsBusyAndOneWaitsIsSkipped() throws Exception {
        byte[] pdf = PdfPagesTest.scannedPdf(1);
        CountDownLatch firstStarted = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch secondRead = new CountDownLatch(1);

        assertThat(shadow.read(pdf, 1, found -> {
            firstStarted.countDown();
            try {
                release.await(10, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        })).isTrue();
        assertThat(firstStarted.await(10, TimeUnit.SECONDS)).isTrue(); // the reader is busy with the first
        assertThat(shadow.read(pdf, 1, found -> secondRead.countDown())).isTrue(); // waits its turn
        assertThat(shadow.read(pdf, 1, found -> { })).isFalse(); // no room left: skipped

        release.countDown();
        assertThat(secondRead.await(10, TimeUnit.SECONDS)).isTrue();
    }
}
