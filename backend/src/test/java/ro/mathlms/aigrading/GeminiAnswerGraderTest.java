package ro.mathlms.aigrading;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import ro.mathlms.aigrading.AnswerGrader.Proposal;
import ro.mathlms.aigrading.AnswerGrader.Task;
import ro.mathlms.aigrading.AnswerGrader.TaskPart;
import ro.mathlms.ingest.GeminiClient;
import ro.mathlms.ingest.PageExtractor.PageImage;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The Gemini grader against a mock server: the strong model, the problem first, then the figure and the pages. */
class GeminiAnswerGraderTest {

    private static final String URL = "https://aiplatform.googleapis.com/v1/projects/proj-1/locations/global"
            + "/publishers/google/models/gemini-4-argon:generateContent";

    @Test
    void sendsTheProblemTheFigureAndThePagesToTheStrongModel() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GeminiAnswerGrader grader = new GeminiAnswerGrader(
                new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash"),
                new ObjectMapper(), "gemini-4-argon", "MEDIUM");
        Task task = new Task("Un teren.", 5, null,
                List.of(new TaskPart("a", "Perimetrul.", 2, "$P = 130$ ... 2p"), new TaskPart("b", "Aria.", 3, "... 3p")),
                new PageImage(new byte[]{9}, "image/png"),
                List.of(new PageImage(new byte[]{1, 2, 3}, "image/jpeg"), new PageImage(new byte[]{4}, "image/jpeg")));
        String answer = """
                {"points": 4, "reason": "Aproape complet.", "confidence": "MEDIUM", "readable": true,
                 "parts": [{"label": "a", "points": 2, "reason": "Corect."}, {"label": "b", "points": 2, "reason": "Fără concluzie."}]}""";

        server.expect(requestTo(URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.systemInstruction.parts[0].text").value(GradingReading.INSTRUCTIONS))
                .andExpect(jsonPath("$.systemInstruction.parts[1].text").value(GradingReading.problem(task)))
                .andExpect(jsonPath("$.contents[0].parts[0].text").value("Figura problemei:"))
                .andExpect(jsonPath("$.contents[0].parts[1].inlineData.mimeType").value("image/png"))
                .andExpect(jsonPath("$.contents[0].parts[2].text").value("Rezolvarea elevului:"))
                .andExpect(jsonPath("$.contents[0].parts[3].text").value("Pagina 1"))
                .andExpect(jsonPath("$.contents[0].parts[4].inlineData.data").value("AQID"))
                .andExpect(jsonPath("$.contents[0].parts[5].text").value("Pagina 2"))
                .andExpect(jsonPath("$.generationConfig.responseJsonSchema.required.length()").value(5))
                .andExpect(jsonPath("$.generationConfig.thinkingConfig.thinkingLevel").value("MEDIUM"))
                .andRespond(withSuccess("""
                        {"candidates": [{"content": {"parts": [{"text": %s}]}, "finishReason": "STOP"}],
                         "usageMetadata": {"promptTokenCount": 4100, "candidatesTokenCount": 300, "thoughtsTokenCount": 5200},
                         "modelVersion": "gemini-4-argon"}
                        """.formatted(new ObjectMapper().valueToTree(answer).toString()), MediaType.APPLICATION_JSON));

        Proposal proposal = grader.grade(task);

        server.verify();
        assertThat(proposal.points()).isEqualTo(4);
        assertThat(proposal.parts()).extracting(AnswerGrader.PartProposal::reason).containsExactly("Corect.", "Fără concluzie.");
        assertThat(proposal.model()).isEqualTo("gemini-4-argon");
        assertThat(proposal.inputTokens()).isEqualTo(4100);
        assertThat(proposal.outputTokens()).isEqualTo(5500);
    }

    @Test
    void theThinkingLevelIsTidiedAndABlankOneLeavesTheModelsDefault() {
        GeminiClient client = new GeminiClient(RestClient.create(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash");
        Task task = new Task("Un teren.", 5, "... 5p", List.of(), null, List.of(new PageImage(new byte[]{1}, "image/jpeg")));

        assertThat(new GeminiAnswerGrader(client, new ObjectMapper(), "gemini-4-argon", " low ").request(task)
                .path("generationConfig").path("thinkingConfig").path("thinkingLevel").asString()).isEqualTo("LOW");
        assertThat(new GeminiAnswerGrader(client, new ObjectMapper(), "gemini-4-argon", " ").request(task)
                .path("generationConfig").has("thinkingConfig")).isFalse();
    }

    @Test
    void anAnswerThatIsNotUsableIsStillCountedWithWhatItCost() {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        List<String> recorded = new java.util.ArrayList<>();
        GeminiClient client = new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash");
        client.setUsageRecorder((feature, model, in, out) -> recorded.add(feature + " " + model + " " + in + " " + out));
        GeminiAnswerGrader grader = new GeminiAnswerGrader(client, new ObjectMapper(), "gemini-4-argon", "LOW");
        Task task = new Task("Un teren.", 5, "... 5p", List.of(), null, List.of(new PageImage(new byte[]{1}, "image/jpeg")));
        String answer = "{\"points\": 0, \"reason\": \"Altă problemă.\", \"confidence\": \"LOW\", \"readable\": false, \"parts\": []}";
        server.expect(requestTo(URL)).andRespond(withSuccess("""
                {"candidates": [{"content": {"parts": [{"text": %s}]}, "finishReason": "STOP"}],
                 "usageMetadata": {"promptTokenCount": 3900, "candidatesTokenCount": 120, "thoughtsTokenCount": 2100},
                 "modelVersion": "gemini-4-argon"}
                """.formatted(new ObjectMapper().valueToTree(answer).toString()), MediaType.APPLICATION_JSON));

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> grader.grade(task))
                .hasMessage(GradingReading.NOT_A_SOLUTION);

        assertThat(recorded).containsExactly("GRADING gemini-4-argon 3900 2220");
    }

    @Test
    void aCutOffAnswerIsCountedToo() {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        List<String> recorded = new java.util.ArrayList<>();
        GeminiClient client = new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash");
        client.setUsageRecorder((feature, model, in, out) -> recorded.add(feature + " " + in + " " + out));
        GeminiAnswerGrader grader = new GeminiAnswerGrader(client, new ObjectMapper(), "gemini-4-argon", "LOW");
        server.expect(requestTo(URL)).andRespond(withSuccess("""
                {"candidates": [{"content": {"parts": []}, "finishReason": "MAX_TOKENS"}],
                 "usageMetadata": {"promptTokenCount": 4000, "thoughtsTokenCount": 32000}}
                """, MediaType.APPLICATION_JSON));

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> grader.grade(
                new Task("P", 5, "b", List.of(), null, List.of(new PageImage(new byte[]{1}, "image/jpeg")))));

        assertThat(recorded).containsExactly("GRADING 4000 32000");
    }

    @Test
    void gradingThinksLowUnlessConfiguredOtherwise() throws Exception {
        org.springframework.beans.factory.annotation.Value value = GeminiAnswerGrader.class.getConstructors()[0]
                .getParameters()[3].getAnnotation(org.springframework.beans.factory.annotation.Value.class);
        assertThat(value.value()).isEqualTo("${app.ai.gemini.grading-thinking-level:LOW}");
    }

    // --- Two tiers: the fast model first, the strong one only when the fast one is not sure ---

    private static final String FAST_URL = "https://aiplatform.googleapis.com/v1/projects/proj-1/locations/global"
            + "/publishers/google/models/gemini-3.8-flash:generateContent";

    private static String reply(String confidence, int points, String model) {
        String answer = ("{\"points\": %d, \"reason\": \"R.\", \"confidence\": \"%s\", \"readable\": true, \"parts\": []}")
                .formatted(points, confidence);
        return """
                {"candidates": [{"content": {"parts": [{"text": %s}]}, "finishReason": "STOP"}],
                 "usageMetadata": {"promptTokenCount": 1000, "candidatesTokenCount": 100},
                 "modelVersion": "%s"}
                """.formatted(new ObjectMapper().valueToTree(answer).toString(), model);
    }

    private static Task smallTask() {
        return new Task("Un teren.", 5, "... 5p", List.of(), null, List.of(new PageImage(new byte[]{1}, "image/jpeg")));
    }

    @Test
    void aSureFastAnswerIsKeptWithASingleCall() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GeminiAnswerGrader grader = new GeminiAnswerGrader(
                new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash"),
                new ObjectMapper(), "gemini-4-argon", "LOW", "gemini-3.8-flash");
        server.expect(requestTo(FAST_URL)).andRespond(withSuccess(reply("HIGH", 5, "gemini-3.8-flash"), MediaType.APPLICATION_JSON));

        Proposal proposal = grader.grade(smallTask());

        server.verify();
        assertThat(proposal.points()).isEqualTo(5);
        assertThat(proposal.model()).isEqualTo("gemini-3.8-flash");
    }

    @Test
    void anUnsureFastAnswerAsksTheStrongModelAndKeepsItsProposal() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        List<String> recorded = new java.util.ArrayList<>();
        GeminiClient client = new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash");
        client.setUsageRecorder((feature, model, in, out) -> recorded.add(feature + " " + model));
        GeminiAnswerGrader grader = new GeminiAnswerGrader(client, new ObjectMapper(), "gemini-4-argon", "LOW", "gemini-3.8-flash");
        server.expect(requestTo(FAST_URL)).andRespond(withSuccess(reply("MEDIUM", 2, "gemini-3.8-flash"), MediaType.APPLICATION_JSON));
        server.expect(requestTo(URL)).andRespond(withSuccess(reply("HIGH", 3, "gemini-4-argon"), MediaType.APPLICATION_JSON));

        Proposal proposal = grader.grade(smallTask());

        server.verify();
        assertThat(proposal.points()).isEqualTo(3);
        assertThat(proposal.model()).isEqualTo("gemini-4-argon");
        assertThat(recorded).containsExactly("GRADING gemini-3.8-flash", "GRADING gemini-4-argon");
    }

    @Test
    void aSureZeroFromTheFastModelIsKeptToo() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GeminiAnswerGrader grader = new GeminiAnswerGrader(
                new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash"),
                new ObjectMapper(), "gemini-4-argon", "LOW", "gemini-3.8-flash");
        server.expect(requestTo(FAST_URL)).andRespond(withSuccess(reply("HIGH", 0, "gemini-3.8-flash"), MediaType.APPLICATION_JSON));

        Proposal proposal = grader.grade(smallTask());

        server.verify();
        assertThat(proposal.points()).isZero();
        assertThat(proposal.model()).isEqualTo("gemini-3.8-flash");
    }

    @Test
    void aSurePartialGradeFromTheFastModelStillAsksTheStrongOne() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        List<String> recorded = new java.util.ArrayList<>();
        GeminiClient client = new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash");
        client.setUsageRecorder((feature, model, in, out) -> recorded.add(feature + " " + model));
        GeminiAnswerGrader grader = new GeminiAnswerGrader(client, new ObjectMapper(), "gemini-4-argon", "LOW", "gemini-3.8-flash");
        // 2 of 5 is where the cheap model misjudges the barem, however sure it says it is
        server.expect(requestTo(FAST_URL)).andRespond(withSuccess(reply("HIGH", 2, "gemini-3.8-flash"), MediaType.APPLICATION_JSON));
        server.expect(requestTo(URL)).andRespond(withSuccess(reply("HIGH", 3, "gemini-4-argon"), MediaType.APPLICATION_JSON));

        Proposal proposal = grader.grade(smallTask());

        server.verify();
        assertThat(proposal.points()).isEqualTo(3);
        assertThat(proposal.model()).isEqualTo("gemini-4-argon");
        assertThat(recorded).containsExactly("GRADING gemini-3.8-flash", "GRADING gemini-4-argon");
    }

    @Test
    void anUnusableFastAnswerFallsBackToTheStrongModel() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GeminiAnswerGrader grader = new GeminiAnswerGrader(
                new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash"),
                new ObjectMapper(), "gemini-4-argon", "LOW", "gemini-3.8-flash");
        server.expect(requestTo(FAST_URL)).andRespond(withSuccess("""
                {"candidates": [{"content": {"parts": []}, "finishReason": "MAX_TOKENS"}], "usageMetadata": {}}
                """, MediaType.APPLICATION_JSON));
        server.expect(requestTo(URL)).andRespond(withSuccess(reply("LOW", 1, "gemini-4-argon"), MediaType.APPLICATION_JSON));

        Proposal proposal = grader.grade(smallTask());

        server.verify();
        assertThat(proposal.points()).isEqualTo(1);
    }

    @Test
    void withNoFastModelEveryAnswerGoesStraightToTheStrongOne() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl(GeminiClient.baseUrl("global"));
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GeminiAnswerGrader grader = new GeminiAnswerGrader(
                new GeminiClient(builder.build(), () -> "ya29.test", "proj-1", "global", "gemini-3.8-flash"),
                new ObjectMapper(), "gemini-4-argon", "LOW", " ");
        server.expect(requestTo(URL)).andRespond(withSuccess(reply("MEDIUM", 4, "gemini-4-argon"), MediaType.APPLICATION_JSON));

        assertThat(grader.grade(smallTask()).points()).isEqualTo(4);
        server.verify();
    }
}
