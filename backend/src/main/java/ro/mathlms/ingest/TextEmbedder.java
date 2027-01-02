package ro.mathlms.ingest;

import java.util.List;

/** Turns texts into vectors that can be compared by meaning: {@link GeminiEmbeddings}, or made-up vectors in tests. */
public interface TextEmbedder {

    /** The model's name, kept next to every vector: vectors of two models cannot be compared. */
    String model();

    /** One vector per text, in the same order, for texts that will be searched (not for a search question). */
    List<float[]> embedDocuments(List<String> texts) throws ExtractionException;
}
