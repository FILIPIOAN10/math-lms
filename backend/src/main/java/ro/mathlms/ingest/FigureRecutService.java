package ro.mathlms.ingest;

import org.springframework.stereotype.Service;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.QuestionImageService;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;

/**
 * A figure imported from a page, cut again in the test editor: from the copy of its page kept with it (the import's
 * page photos themselves are deleted once the test is made), with the same cleaning as the first cut. No AI call.
 */
@Service
public class FigureRecutService {

    private final QuestionImageService images;

    public FigureRecutService(QuestionImageService images) {
        this.images = images;
    }

    /** Cuts the question's picture again at {@code box} ([ymin, xmin, ymax, xmax], 0-1000 of the kept part). */
    public void recut(Long itemId, List<Integer> box) {
        requireRectangle(box);
        byte[] kept;
        try {
            kept = images.loadFigureSource(itemId).getContentAsByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("Nu am putut citi pagina desenului", e);
        }
        byte[] cut;
        try {
            cut = FigureCropper.crop(kept, box);
        } catch (IOException e) {
            throw new UncheckedIOException("Nu am putut decupa desenul", e);
        }
        images.replaceFigure(itemId, AiImportService.figureUpload(cut), box);
    }

    private static void requireRectangle(List<Integer> box) {
        boolean ok = box != null && box.size() == 4 && box.stream().allMatch(v -> v != null && v >= 0 && v <= 1000)
                && box.get(0) < box.get(2) && box.get(1) < box.get(3);
        if (!ok) {
            throw new InvalidQuizException("Chenarul desenului trebuie să fie un dreptunghi în interiorul paginii.");
        }
    }
}
