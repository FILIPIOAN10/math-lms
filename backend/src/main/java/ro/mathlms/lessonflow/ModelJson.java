package ro.mathlms.lessonflow;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.Optional;
import java.util.regex.Pattern;

/**
 * A model's JSON answer, with the slips of LaTeX inside JSON put right: a backslash left single either breaks the JSON
 * ("\circ") or is read as a control character ("\to" = a TAB and "o", "\neq" = a new line and "eq").
 */
final class ModelJson {

    static final ObjectMapper JSON = JsonMapper.shared();

    private static final Pattern LONE_BACKSLASH = Pattern.compile("\\\\\\\\|\\\\(?![\"\\\\/bfnrt]|u[0-9a-fA-F]{4})");
    private static final Pattern NEW_LINE = Pattern.compile("\n(?=(?:eq|eg|ot|otin|abla|ewline)(?![a-zăâîșț]))");

    private ModelJson() {
    }

    static Optional<ObjectNode> read(String text) {
        JsonNode json;
        try {
            json = JSON.readTree(text);
        } catch (JacksonException broken) {
            try {
                json = JSON.readTree(LONE_BACKSLASH.matcher(text).replaceAll("\\\\\\\\"));
            } catch (JacksonException stillBroken) {
                return Optional.empty();
            }
        }
        return json instanceof ObjectNode object ? Optional.of((ObjectNode) repaired(object)) : Optional.empty();
    }

    private static JsonNode repaired(JsonNode node) {
        if (node.isString()) {
            return JSON.getNodeFactory().stringNode(latex(node.asString()));
        }
        if (node instanceof ArrayNode array) {
            ArrayNode out = JSON.createArrayNode();
            array.forEach(value -> out.add(repaired(value)));
            return out;
        }
        if (node instanceof ObjectNode object) {
            ObjectNode out = JSON.createObjectNode();
            object.properties().forEach(entry -> out.set(entry.getKey(), repaired(entry.getValue())));
            return out;
        }
        return node;
    }

    static String latex(String text) {
        String out = text.replaceAll("\b(?=[A-Za-z])", "\\\\b").replaceAll("\f(?=[A-Za-z])", "\\\\f")
                .replaceAll("\t(?=[A-Za-z])", "\\\\t").replaceAll("\r(?=[A-Za-z]{2})", "\\\\r");
        return NEW_LINE.matcher(out).replaceAll("\\\\n");
    }
}
