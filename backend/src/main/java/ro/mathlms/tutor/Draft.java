package ro.mathlms.tutor;

import tools.jackson.core.JacksonException;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the model must return: whether the passages cover the exercise, the text, and the numbers of the passages it
 * relies on. Read with the repairs of the Python tutor ({@code tutor.help_chain}): a model writing LaTeX inside JSON
 * often leaves its backslashes single, so {@code \circ} breaks the whole answer and {@code \times} arrives as a tab.
 */
record Draft(boolean covered, String text, List<Integer> sourceIds) {

    /** The JSON schema the model is held to, the one Python sends. */
    static final String SCHEMA = """
            {"title": "Draft", "description": "What the model must return, as a strict JSON schema.", "type": "object",
             "properties": {
               "covered": {"type": "boolean",
                 "description": "True only if the numbered passages contain what this level needs."},
               "text": {"type": "string",
                 "description": "The help for this level, in Romanian, LaTeX between $...$. Empty if not covered."},
               "source_ids": {"type": "array", "items": {"type": "integer"},
                 "description": "Numbers of the passages the text relies on. Empty if not covered."}},
             "required": ["covered", "text", "source_ids"]}
            """;

    private static final ObjectMapper JSON = JsonMapper.builder()
            .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS).build();

    /** A doubled backslash (left alone), or one JSON does not expect there. */
    private static final Pattern LONE_BACKSLASH = Pattern.compile("\\\\\\\\|\\\\(?![\"/]|u[0-9a-fA-F]{4}|n(?![a-z]))");

    private static final Map<Character, String> CONTROL_TO_LATEX =
            Map.of('\t', "\\t", '\f', "\\f", '\b', "\\b", '\r', "\\r", '\u000b', "\\v");

    /** The draft and the passages it cites, or why it may not be shown. */
    record Checked(String text, List<TutorAnswers.Source> sources, String refusal) {
    }

    /** The draft in the model's answer; empty when there is none, even after the repair. */
    static Optional<Draft> read(String answer) {
        return parsed(answer).or(() -> {
            int start = answer.indexOf('{');
            int end = answer.lastIndexOf('}');
            return start < 0 || end <= start ? Optional.empty()
                    : parsed(LONE_BACKSLASH.matcher(answer.substring(start, end + 1))
                    .replaceAll(Matcher.quoteReplacement("\\\\")));
        }).map(draft -> new Draft(draft.covered, withLatexRestored(draft.text), draft.sourceIds));
    }

    private static Optional<Draft> parsed(String json) {
        JsonNode node;
        try {
            node = JSON.readTree(json);
        } catch (JacksonException e) {
            return Optional.empty();
        }
        if (!node.path("covered").isBoolean() || !node.path("text").isString() || !node.path("source_ids").isArray()) {
            return Optional.empty();
        }
        List<Integer> ids = new ArrayList<>();
        for (JsonNode id : node.get("source_ids")) {
            if (!id.canConvertToInt()) {
                return Optional.empty();
            }
            ids.add(id.asInt());
        }
        return Optional.of(new Draft(node.get("covered").asBoolean(), node.get("text").asString(), ids));
    }

    /** Control characters never belong in an explanation: each is the start of a LaTeX command that JSON ate. */
    private static String withLatexRestored(String text) {
        StringBuilder restored = new StringBuilder();
        for (char c : text.toCharArray()) {
            restored.append(CONTROL_TO_LATEX.getOrDefault(c, String.valueOf(c)));
        }
        return restored.toString();
    }

    /** An answer that cites none of the passages it was given is not shown: nobody could check it. */
    Checked checkedAgainst(List<PassageSearch.Passage> passages) {
        String shown = PassageText.strip(text);
        if (!covered || shown.isEmpty()) {
            return new Checked("", List.of(), "not_covered");
        }
        List<TutorAnswers.Source> cited = new LinkedHashSet<>(sourceIds).stream()
                .flatMap(n -> passages.stream().filter(passage -> passage.n() == n))
                .map(p -> new TutorAnswers.Source(p.n(), p.code(), p.title(), p.bookPage())).toList();
        return cited.isEmpty() ? new Checked("", List.of(), "no_citation") : new Checked(shown, cited, null);
    }
}
