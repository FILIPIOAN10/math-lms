package ro.mathlms.tutor;

import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.ingest.TextEmbedder;

import java.util.List;

/**
 * Embedding texts for the tutor's indexes and search: the vectors as pgvector reads them, a failure as a
 * {@link TutorException}.
 */
final class Vectors {

    private Vectors() {
    }

    /** One {@code [0.1,0.2,...]} per text, in the same order. */
    static List<String> of(TextEmbedder embedder, List<String> texts) {
        if (texts.isEmpty()) {
            return List.of();
        }
        try {
            return embedder.embedDocuments(texts).stream().map(Vectors::literal).toList();
        } catch (ExtractionException e) {
            throw new TutorException(e.getMessage(), e);
        }
    }

    /** The vector of a question, to search with. */
    static String ofQuestion(TextEmbedder embedder, String question) {
        try {
            return literal(embedder.embedQuestion(question));
        } catch (ExtractionException e) {
            throw new TutorException(e.getMessage(), e);
        }
    }

    private static String literal(float[] vector) {
        StringBuilder out = new StringBuilder("[");
        for (int i = 0; i < vector.length; i++) {
            out.append(i == 0 ? "" : ",").append(vector[i]);
        }
        return out.append(']').toString();
    }
}
