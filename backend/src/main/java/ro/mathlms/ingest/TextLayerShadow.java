package ro.mathlms.ingest;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.Optional;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

/**
 * SHADOW mode of app.ai.savings.text-layer (audit L2): a PDF's own text is read only to log whether it would have
 * spared the AI, so it is read after the upload is stored, on one thread of its own. No request waits on it, no
 * database connection is held while PDFBox works (it cannot be interrupted), and it never takes a renderer from a
 * teacher's upload. While that thread is busy and another PDF already waits, a new one is skipped: it is only a
 * measurement.
 */
@Component
class TextLayerShadow {

    private static final Logger log = LoggerFactory.getLogger(TextLayerShadow.class);
    private static final AtomicInteger THREAD_NUMBER = new AtomicInteger();

    private final ThreadPoolExecutor reader = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(1), task -> {
                Thread thread = new Thread(task, "pdf-text-shadow-" + THREAD_NUMBER.incrementAndGet());
                thread.setDaemon(true);
                return thread;
            }, new ThreadPoolExecutor.AbortPolicy());

    /**
     * Reads the text layer of {@code pdf} later and hands it to {@code then}: empty when it is not usable or the PDF has
     * another number of pages than {@code pageCount}. Returns at once; false when skipped, the reader being busy.
     */
    boolean read(byte[] pdf, int pageCount, Consumer<Optional<PdfTextLayer.Layer>> then) {
        try {
            reader.execute(() -> {
                try {
                    then.accept(PdfPages.textLayerNow(pdf, pageCount));
                } catch (RuntimeException e) {
                    log.warn("PDF text layer (SHADOW): the measurement failed", e);
                }
            });
            return true;
        } catch (RejectedExecutionException e) {
            log.info("PDF text layer (SHADOW): not measured, the reader is still busy with another PDF");
            return false;
        }
    }

    @PreDestroy
    void stop() {
        reader.shutdownNow();
    }
}
