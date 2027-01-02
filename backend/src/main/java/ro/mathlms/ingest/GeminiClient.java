package ro.mathlms.ingest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import ro.mathlms.aiusage.AiUsageRecorder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Gemini on Google Cloud (Vertex AI, now "Agent Platform"): one {@code generateContent} call, signed in as the service
 * account, and the reply reduced to its visible text and token counts. Shared by {@link GeminiPageExtractor} and
 * {@link GeminiChapterSuggester}, which only build the request body. Billed to the Google Cloud project, so a free-trial
 * credit pays for it (the AI Studio API is excluded from that credit).
 *
 * <p>Settings ({@code app.ai.gemini.*}): the project id, the location ({@code global}, or a region such as
 * {@code europe-west1}, which serves fewer models) and the model. Every failure becomes an {@link ExtractionException}
 * worded for the teacher.
 */
@Component
public class GeminiClient {

    private static final Logger log = LoggerFactory.getLogger(GeminiClient.class);

    static final Duration TIMEOUT = Duration.ofSeconds(180);
    private static final String GLOBAL = "global";
    private static final String EUROPEAN_UNION = "eu";

    static final String NO_PROJECT = "Proiectul Google Cloud (GEMINI_PROJECT) lipsește din configurarea serverului.";
    static final String NO_ACCESS = "Contul Google nu are acces la Gemini: verifică rolul „Agent Platform user” și că "
            + "API-ul e pornit în proiect.";
    static final String NO_MODEL = "Modelul Gemini setat nu există în regiunea aleasă (GEMINI_MODEL/GEMINI_STRONG_MODEL, "
            + "GEMINI_LOCATION/GEMINI_GRADING_LOCATION).";
    static final String RATE_LIMITED = "Google e ocupat momentan și a refuzat cererea de mai multe ori. Încearcă din nou "
            + "peste câteva minute (pozele rămân salvate).";
    static final String UNAVAILABLE = "Google nu răspunde acum. Încearcă din nou peste câteva minute.";
    static final String REJECTED = "Google a respins cererea. Verifică pozele (format, mărime) și încearcă din nou.";

    /**
     * Pauses before asking again when Google answers "busy" (429 RESOURCE_EXHAUSTED: no free shared capacity at that
     * moment, not the credit) or a 5xx: Google's own advice is truncated exponential backoff. Only answers that come
     * back at once are retried - a timeout is not - so the worst case stays about two minutes over one read, well under
     * the 10 minutes after which a read is taken as stuck.
     */
    static final List<Duration> BACKOFF = List.of(Duration.ofSeconds(10), Duration.ofSeconds(30), Duration.ofSeconds(60));
    private static final Set<Integer> RETRIED = Set.of(429, 500, 502, 503, 504);

    /** Finish reasons that mean "the model would not answer", not "the answer is broken". */
    private static final Set<String> BLOCKED = Set.of("SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII",
            "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT", "IMAGE_RECITATION");

    /** Where the bearer token comes from: {@link GoogleAccessTokens}, or a fixed string in tests. */
    @FunctionalInterface
    public interface AccessToken {
        String get() throws ExtractionException;
    }

    /** The answer's visible text (thoughts left out) and what it cost; output tokens include the thinking. */
    public record Reply(String text, String model, Integer inputTokens, Integer outputTokens) {
    }

    private final RestClient restClient;
    private final AccessToken accessToken;
    private final String project;
    private final String location;
    private final String model;
    private final List<Duration> backoff;
    /** Every request goes to the one host this client was made with, whatever its location ({@code base-url}). */
    private final boolean oneHost;

    private AiUsageRecorder usageRecorder = AiUsageRecorder.NONE;

    /** Where each billed call is noted (Spring sets the real one; tests may pass their own). */
    @Autowired(required = false)
    public void setUsageRecorder(AiUsageRecorder usageRecorder) {
        this.usageRecorder = usageRecorder == null ? AiUsageRecorder.NONE : usageRecorder;
    }

    @Autowired
    public GeminiClient(RestClient.Builder builder, GoogleAccessTokens accessTokens,
                        @Value("${app.ai.gemini.project:}") String project,
                        @Value("${app.ai.gemini.location:global}") String location,
                        @Value("${app.ai.gemini.model:gemini-3.8-flash}") String model,
                        @Value("${app.ai.gemini.base-url:}") String host) {
        // A host of our own is the make-believe Google of the browser tests: it never gets a real Google token.
        this(builder.clone().baseUrl(host.isBlank() ? baseUrl(location) : host.strip()).requestFactory(timeouts(TIMEOUT)).build(),
                host.isBlank() ? accessTokens : () -> "none", project, location, model, BACKOFF, !host.isBlank());
    }

    /** For tests: a client bound to a mock server, asking once (no retries). */
    public GeminiClient(RestClient restClient, AccessToken accessToken, String project, String location, String model) {
        this(restClient, accessToken, project, location, model, List.of());
    }

    /** For tests: a client bound to a mock server, with these pauses between tries (zero = at once). */
    GeminiClient(RestClient restClient, AccessToken accessToken, String project, String location, String model,
                 List<Duration> backoff) {
        this(restClient, accessToken, project, location, model, backoff, false);
    }

    private GeminiClient(RestClient restClient, AccessToken accessToken, String project, String location, String model,
                         List<Duration> backoff, boolean oneHost) {
        this.oneHost = oneHost;
        this.backoff = List.copyOf(backoff);
        this.restClient = restClient;
        this.accessToken = accessToken;
        this.project = project == null ? "" : project.strip();
        this.location = location == null || location.isBlank() ? GLOBAL : location.strip();
        this.model = model;
    }

    /**
     * The same client for a request with a person in front of the screen: a busy Google is asked again after 1 and 3
     * seconds, not over two minutes. How long the whole answer may take is for the caller to decide.
     */
    GeminiClient whileSomeoneWaits() {
        GeminiClient hurried = new GeminiClient(restClient, accessToken, project, location, model,
                backoff.isEmpty() ? backoff : List.of(Duration.ofSeconds(1), Duration.ofSeconds(3)), oneHost);
        hurried.setUsageRecorder(usageRecorder);
        return hurried;
    }

    /** The same client for an answer that takes longer to write than {@link #TIMEOUT}; only for work in the background. */
    public GeminiClient withReadTimeout(Duration timeout) {
        GeminiClient patient = new GeminiClient(restClient.mutate().requestFactory(timeouts(timeout)).build(), accessToken,
                project, location, model, backoff, oneHost);
        patient.setUsageRecorder(usageRecorder);
        return patient;
    }

    private static SimpleClientHttpRequestFactory timeouts(Duration read) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(10));
        factory.setReadTimeout(read);
        return factory;
    }

    /** {@code global} has its own host; a region is served from {@code <region>-aiplatform.googleapis.com}. */
    public static String baseUrl(String location) {
        String normalized = location == null || location.isBlank() ? GLOBAL : location.strip();
        if (GLOBAL.equals(normalized)) return "https://aiplatform.googleapis.com";
        if (EUROPEAN_UNION.equals(normalized)) return "https://aiplatform.eu.rep.googleapis.com";
        if ("us".equals(normalized)) return "https://aiplatform.us.rep.googleapis.com";
        return "https://" + normalized + "-aiplatform.googleapis.com";
    }

    String model() {
        return model;
    }

    /**
     * Sets how long the model thinks ({@code LOW}, {@code MEDIUM}, {@code HIGH}) in a request's generationConfig. A
     * blank level leaves it out, so the model's default applies - never an empty value Google would answer 400 to.
     */
    public static void thinkingLevel(ObjectNode generationConfig, String level) {
        if (level != null && !level.isBlank()) {
            generationConfig.putObject("thinkingConfig").put("thinkingLevel", level.strip().toUpperCase(Locale.ROOT));
        }
    }

    /** Sends {@code body} (contents, systemInstruction, generationConfig) and returns Vertex's raw answer. */
    public JsonNode generate(ObjectNode body) throws ExtractionException {
        return generate(body, model);
    }

    /**
     * The same, to another model of the same project and location: the barem reader and the grader ask the strongest
     * one ({@code app.ai.gemini.strong-model}), the page reader keeps the cheaper default.
     */
    public JsonNode generate(ObjectNode body, String model) throws ExtractionException {
        return generate(body, model, location);
    }

    /** Sends sensitive grading images and text through the selected jurisdiction-specific endpoint. */
    public JsonNode generate(ObjectNode body, String model, String requestLocation) throws ExtractionException {
        return call(body, model, requestLocation, "generateContent");
    }

    /** Sends {@code body} (instances, parameters) to an embedding model and returns Vertex's raw answer. */
    JsonNode predict(ObjectNode body, String model) throws ExtractionException {
        return call(body, model, location, "predict");
    }

    private JsonNode call(ObjectNode body, String model, String requestLocation, String method)
            throws ExtractionException {
        if (project.isEmpty()) {
            throw new ExtractionException(NO_PROJECT);
        }
        String targetLocation = requestLocation == null || requestLocation.isBlank() ? location : requestLocation.strip();
        String bearer = accessToken.get();
        JsonNode response;
        try {
            response = postWithRetries(body, bearer, model, targetLocation, method);
        } catch (RestClientResponseException e) {
            // The body explains a 400/404 (bad image, unknown model); it never contains the token.
            log.warn("Gemini answered {}: {}", e.getStatusCode().value(), e.getResponseBodyAsString());
            throw new ExtractionException(messageFor(e.getStatusCode()), e);
        } catch (ResourceAccessException e) {
            log.warn("Gemini could not be reached: {}", e.getMessage());
            throw new ExtractionException(e.getCause() instanceof java.net.SocketTimeoutException
                    ? PageReading.TOO_SLOW : UNAVAILABLE, e);
        }
        if (response == null) {
            throw new ExtractionException(PageReading.UNREADABLE_ANSWER);
        }
        return response;
    }

    /** One call, asked again after each pause in {@link #backoff} while Google answers "busy". */
    private JsonNode postWithRetries(ObjectNode body, String bearer, String model, String requestLocation,
                                     String method) throws ExtractionException {
        for (int attempt = 0; ; attempt++) {
            try {
                String uri = oneHost || requestLocation.equals(location)
                        ? "/v1/projects/{project}/locations/{location}/publishers/google/models/{model}:{method}"
                        : baseUrl(requestLocation)
                        + "/v1/projects/{project}/locations/{location}/publishers/google/models/{model}:{method}";
                return restClient.post()
                        .uri(uri, project, requestLocation, model, method)
                        .header("Authorization", "Bearer " + bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(body)
                        .retrieve()
                        .body(JsonNode.class);
            } catch (RestClientResponseException e) {
                if (attempt >= backoff.size() || !RETRIED.contains(e.getStatusCode().value())) {
                    throw e;
                }
                Duration pause = backoff.get(attempt);
                log.info("Gemini answered {} (busy), asking again in {} s ({}/{})", e.getStatusCode().value(),
                        pause.toSeconds(), attempt + 1, backoff.size());
                try {
                    Thread.sleep(pause);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new ExtractionException(UNAVAILABLE, interrupted);
                }
            }
        }
    }

    static String messageFor(HttpStatusCode status) {
        return switch (status.value()) {
            case 401, 403 -> NO_ACCESS;
            case 404 -> NO_MODEL;
            case 429 -> RATE_LIMITED;
            default -> status.is5xxServerError() ? UNAVAILABLE : REJECTED;
        };
    }

    /**
     * The first candidate's visible text; a block, a cut-off or an empty answer is an {@link ExtractionException}. The
     * call is noted for {@code feature} first: Google bills it whatever the answer turns out to be.
     */
    public Reply reply(JsonNode response, String feature) throws ExtractionException {
        JsonNode usage = response.path("usageMetadata");
        Integer input = usage.has("promptTokenCount") ? usage.get("promptTokenCount").asInt() : null;
        Integer output = usage.has("candidatesTokenCount") || usage.has("thoughtsTokenCount")
                ? usage.path("candidatesTokenCount").asInt(0) + usage.path("thoughtsTokenCount").asInt(0)
                : null;
        String answeredBy = response.path("modelVersion").asString(model);
        int cached = usage.path("cachedContentTokenCount").asInt(0);
        if (cached > 0) {
            log.info("Gemini cache hit ({}): {} of {} prompt tokens served from the cache", feature, cached, input);
        }
        usageRecorder.record(feature, answeredBy, input, output);
        String blockReason = response.path("promptFeedback").path("blockReason").asString("");
        if (!blockReason.isEmpty()) {
            log.warn("Gemini blocked the request: {}", blockReason);
            throw new ExtractionException(PageReading.REFUSED);
        }
        JsonNode candidate = response.path("candidates").path(0);
        if (candidate.isMissingNode()) {
            log.warn("Gemini answer without candidates");
            throw new ExtractionException(PageReading.UNREADABLE_ANSWER);
        }
        String finishReason = candidate.path("finishReason").asString("");
        if ("MAX_TOKENS".equals(finishReason)) {
            log.warn("Gemini answer cut off at the output limit");
            throw new ExtractionException(PageReading.TOO_LONG);
        }
        if (BLOCKED.contains(finishReason)) {
            log.warn("Gemini stopped the answer: {}", finishReason);
            throw new ExtractionException(PageReading.REFUSED);
        }
        StringBuilder text = new StringBuilder();
        for (JsonNode part : candidate.path("content").path("parts")) {
            if (!part.path("thought").asBoolean(false) && part.path("text").isString()) {
                text.append(part.get("text").asString());
            }
        }
        if (text.isEmpty()) {
            log.warn("Gemini answer without text, finish reason {}", finishReason);
            throw new ExtractionException(PageReading.UNREADABLE_ANSWER);
        }
        return new Reply(text.toString(), answeredBy, input, output);
    }
}
