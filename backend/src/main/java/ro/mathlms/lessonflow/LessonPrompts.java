package ro.mathlms.lessonflow;

import org.springframework.core.io.ClassPathResource;
import ro.mathlms.lessonflow.LessonMaterial.Chapter;
import ro.mathlms.lessonflow.LessonMaterial.Source;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.stream.Collectors;

/**
 * What the model is asked, in {@code resources/lessonflow}: the same rules and shapes as the lesson tools (tutor/);
 * their {@code test_backend_prompts.py} fails when one side changes alone.
 */
final class LessonPrompts {

    static final String WRITE = text("write.txt");
    static final String CORRECT = WRITE + text("correct.txt");
    static final String REVIEW = text("review.txt");
    static final String LESSON_SCHEMA = text("lesson-schema.json");
    static final String REVIEW_SCHEMA = text("review-schema.json");
    /** The teacher's answers where the sources disagree: they come before the sources, for every chapter. */
    private static final List<String> DECISIONS =
            ModelJson.JSON.readValue(text("teacher-decisions.json"), new TypeReference<List<String>>() { });

    private LessonPrompts() {
    }

    private static String text(String file) {
        try {
            // A checkout on Windows may have turned the line ends into CRLF.
            return new ClassPathResource("lessonflow/" + file).getContentAsString(StandardCharsets.UTF_8)
                    .replace("\r\n", "\n");
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static String write(LessonMaterial material) {
        return opening(material) + "<sources>\n" + material.sources().stream().map(s -> "<source id=\"" + s.id()
                        + "\" kind=\"" + s.kind() + "\" where=\"" + s.label() + "\">\n" + s.text() + "\n</source>")
                .collect(Collectors.joining("\n\n")) + "\n</sources>";
    }

    /** The whole lesson again, with what the checks found and, when there is one, what the teacher asked for. */
    static String correct(LessonMaterial material, JsonNode lesson, List<LessonCheck.Finding> findings, String remarks) {
        ArrayNode problems = ModelJson.JSON.createArrayNode();
        if (!remarks.isBlank()) {
            problem(problems, "teacher", "red", List.of(remarks));
        }
        findings.stream().filter(f -> f.colour() != LessonCheck.Colour.GREEN)
                .forEach(f -> problem(problems, f.id(), f.colour().label(), f.reasons()));
        return write(material) + "\n\n<draft>\n" + lesson + "\n</draft>\n\n<problems>\n" + problems + "\n</problems>";
    }

    private static void problem(ArrayNode problems, String id, String colour, List<String> reasons) {
        ArrayNode said = problems.addObject().put("id", id).put("colour", colour).putArray("problems");
        reasons.forEach(said::add);
    }

    /** Every source, not only the cited ones: the reviewer also says what the lesson leaves out. */
    static String review(LessonMaterial material, Lesson lesson) {
        ArrayNode claims = ModelJson.JSON.createArrayNode();
        for (Lesson.Claim claim : lesson.claims()) {
            ObjectNode item = claims.addObject().put("id", claim.id()).put("where", claim.where()).put("text", claim.text());
            claim.sourceIds().forEach(item.putArray("source_ids")::add);
            item.put("own", claim.json().path("own").asBoolean(false));
            item.putArray("checks").addAll(claim.json().path("checks").valueStream().toList());
        }
        return opening(material) + "<sources>\n" + material.sources().stream().map(s -> "<source id=\"" + s.id()
                        + "\" where=\"" + s.label() + "\">\n" + s.text() + "\n</source>")
                .collect(Collectors.joining("\n\n")) + "\n</sources>\n\n<claims>\n" + claims + "\n</claims>";
    }

    private static String opening(LessonMaterial material) {
        Chapter chapter = material.chapter();
        return "<chapter>" + chapter.code() + " · " + chapter.title() + "</chapter>\n\n<chapters>\n"
                + material.chapters().stream().filter(c -> !c.code().equals(chapter.code()))
                .map(c -> c.code() + ": " + c.title()).collect(Collectors.joining("\n"))
                + "\n</chapters>\n\n<teacher_decisions>\n"
                + DECISIONS.stream().map(d -> "- " + d).collect(Collectors.joining("\n"))
                + "\n</teacher_decisions>\n\n";
    }
}
