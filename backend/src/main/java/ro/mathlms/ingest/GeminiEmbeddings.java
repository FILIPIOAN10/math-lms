package ro.mathlms.ingest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ro.mathlms.aiusage.AiUsageRecorder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;

/**
 * Embeddings from Gemini on Vertex AI, through {@link GeminiClient}. The request is the one the Python tutor's library
 * sends (same task types, same size), so the vectors of the two are the same and can share a table.
 *
 * <p>Only for models served by {@code :predict}, as {@code gemini-embedding-001} is; the newer ones have another method.
 */
@Component
public class GeminiEmbeddings implements TextEmbedder {

    private static final Logger log = LoggerFactory.getLogger(GeminiEmbeddings.class);

    /** The size of the {@code embedding} columns (V36, V71). */
    public static final int DIMENSIONS = 1536;
    /** Google takes at most 250 texts and 20 000 tokens in one request; a token is rarely under two characters. */
    static final int MAX_TEXTS = 100;
    static final int MAX_CHARS = 30_000;

    private final GeminiClient client;
    private final GeminiClient questionClient;
    private final ObjectMapper objectMapper;
    private final AiUsageRecorder usage;
    private final String model;

    public GeminiEmbeddings(GeminiClient client, ObjectMapper objectMapper, AiUsageRecorder usage,
                            @Value("${app.tutor.embedding-model:gemini-embedding-001}") String model) {
        this.client = client;
        this.questionClient = client.whileSomeoneWaits();
        this.objectMapper = objectMapper;
        this.usage = usage;
        this.model = model;
    }

    @Override
    public String model() {
        return model;
    }

    @Override
    public List<float[]> embedDocuments(List<String> texts) throws ExtractionException {
        List<float[]> vectors = new ArrayList<>(texts.size());
        for (List<String> batch : batches(texts)) {
            vectors.addAll(embed(client, batch, "RETRIEVAL_DOCUMENT"));
        }
        return vectors;
    }

    @Override
    public float[] embedQuestion(String question) throws ExtractionException {
        try {
            return embed(questionClient, List.of(question), "RETRIEVAL_QUERY").getFirst();
        } catch (ExtractionException e) {
            throw new ExtractionException(TextWording.of(e), e);
        }
    }

    static List<List<String>> batches(List<String> texts) {
        List<List<String>> batches = new ArrayList<>();
        List<String> current = new ArrayList<>();
        int chars = 0;
        for (String text : texts) {
            if (!current.isEmpty() && (current.size() == MAX_TEXTS || chars + text.length() > MAX_CHARS)) {
                batches.add(current);
                current = new ArrayList<>();
                chars = 0;
            }
            current.add(text);
            chars += text.length();
        }
        if (!current.isEmpty()) {
            batches.add(current);
        }
        return batches;
    }

    private List<float[]> embed(GeminiClient client, List<String> texts, String taskType) throws ExtractionException {
        ObjectNode body = objectMapper.createObjectNode();
        ArrayNode instances = body.putArray("instances");
        for (String text : texts) {
            instances.addObject().put("content", text).put("task_type", taskType);
        }
        body.putObject("parameters").put("outputDimensionality", DIMENSIONS);

        JsonNode predictions = client.predict(body, model).path("predictions");
        int tokens = 0;
        for (JsonNode prediction : predictions) {
            tokens += prediction.path("embeddings").path("statistics").path("token_count").asInt(0);
        }
        usage.record(AiUsageRecorder.EMBEDDINGS, model, tokens, 0);  // billed whatever the answer looks like
        if (predictions.size() != texts.size()) {
            log.warn("Gemini gave {} vectors for {} texts", predictions.size(), texts.size());
            throw new ExtractionException(PageReading.UNREADABLE_ANSWER);
        }
        List<float[]> vectors = new ArrayList<>(texts.size());
        for (JsonNode prediction : predictions) {
            JsonNode embedding = prediction.path("embeddings");
            if (embedding.path("statistics").path("truncated").asBoolean(false)) {
                log.warn("A text was too long for {}: only its beginning was embedded", model);
            }
            vectors.add(vector(embedding.path("values")));
        }
        return vectors;
    }

    private static float[] vector(JsonNode values) throws ExtractionException {
        if (values.size() != DIMENSIONS) {
            log.warn("Gemini gave a vector of {} numbers instead of {}", values.size(), DIMENSIONS);
            throw new ExtractionException(PageReading.UNREADABLE_ANSWER);
        }
        float[] vector = new float[DIMENSIONS];
        for (int i = 0; i < DIMENSIONS; i++) {
            vector[i] = (float) values.get(i).asDouble();
        }
        return vector;
    }
}
