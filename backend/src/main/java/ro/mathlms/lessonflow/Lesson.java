package ro.mathlms.lessonflow;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * The lesson as the model writes it ({@code lesson-schema.json}): its claims in reading order, each with an id made of
 * its place ("def2.ex"), and the Markdown a student reads. The same ids and the same text as the lesson tools
 * ({@code tutor.synthesize}), so the teacher's page shows both alike.
 */
record Lesson(JsonNode json) {

    /** One statement of the lesson; {@code where} is its place, for the teacher. */
    record Claim(String id, String where, JsonNode json) {

        String text() {
            return string(json, "text");
        }

        List<String> sourceIds() {
            List<String> ids = new ArrayList<>();
            json.path("source_ids").forEach(id -> ids.add(id.asString("")));
            return ids;
        }
    }

    /** "1. Înlocuim ...": the list numbers it already. */
    private static final Pattern NUMBERED = Pattern.compile("^\\d+[.)]\\s+");

    static String string(JsonNode node, String field) {
        return node.path(field).asString("");
    }

    List<Claim> claims() {
        List<Claim> out = new ArrayList<>();
        list(out, "idea.", "Ideea pe scurt", json.path("idea"));
        int d = 0;
        for (JsonNode definition : json.path("definitions")) {
            d++;
            String where = "Definiție: " + string(definition, "term");
            list(out, "def" + d + ".", where, definition.path("claims"));
            if (written(definition.path("example"))) {
                out.add(new Claim("def" + d + ".ex", where + " (exemplu)", definition.path("example")));
            }
            if (written(definition.path("counterexample"))) {
                out.add(new Claim("def" + d + ".cex", where + " (contraexemplu)", definition.path("counterexample")));
            }
        }
        list(out, "formula.", "Formule și proprietăți", json.path("formulas"));
        int t = 0;
        for (JsonNode type : json.path("problem_types")) {
            t++;
            String where = "Tip de problemă: " + string(type, "name");
            list(out, "type" + t + ".m", where + " (metoda)", type.path("method"));
            int e = 0;
            for (JsonNode example : type.path("examples")) {
                e++;
                String id = "type" + t + ".ex" + e;
                String place = where + " (exemplul " + e + ", ";
                out.add(new Claim(id + ".s", place + "enunț)", example.path("statement")));
                int p = 0;
                for (JsonNode step : example.path("steps")) {
                    p++;
                    out.add(new Claim(id + ".p" + p, place + "pasul " + p + ")", step));
                }
                out.add(new Claim(id + ".r", place + "răspuns)", example.path("answer")));
            }
        }
        list(out, "mistake.", "Greșeli frecvente", json.path("mistakes"));
        list(out, "recap.", "Fișă de recapitulare", json.path("recap"));
        return out;
    }

    private static void list(List<Claim> out, String id, String where, JsonNode claims) {
        int i = 0;
        for (JsonNode claim : claims) {
            out.add(new Claim(id + ++i, where, claim));
        }
    }

    private static boolean written(JsonNode claim) {
        return !string(claim, "text").isBlank();
    }

    /** Markdown with LaTeX, without the title: the chapter page shows it. */
    String markdown() {
        List<String> out = new ArrayList<>(List.of("## Ce trebuie să știi înainte", ""));
        for (JsonNode p : json.path("prerequisites")) {
            out.add("- **" + string(p, "idea") + "** (" + string(p, "code") + "): " + string(p, "why"));
        }
        out.addAll(List.of("", "## Ideea pe scurt", ""));
        json.path("idea").forEach(c -> out.add(say(c)));
        out.addAll(List.of("", "## Definiții", ""));
        for (JsonNode definition : json.path("definitions")) {
            out.addAll(List.of("### " + string(definition, "term"), ""));
            definition.path("claims").forEach(c -> out.add(say(c)));
            if (written(definition.path("example"))) {
                out.addAll(List.of("", "*Exemplu:* " + say(definition.path("example"))));
            }
            if (written(definition.path("counterexample"))) {
                out.addAll(List.of("", "*Contraexemplu:* " + say(definition.path("counterexample"))));
            }
            out.add("");
        }
        out.addAll(List.of("## Formule și proprietăți", ""));
        json.path("formulas").forEach(c -> out.add("- " + say(c)));
        out.addAll(List.of("", "## Tipuri de probleme EN", ""));
        for (JsonNode type : json.path("problem_types")) {
            out.addAll(List.of("### " + string(type, "name"), "", "**Metoda:**", ""));
            numbered(out, type.path("method"));
            int e = 0;
            for (JsonNode example : type.path("examples")) {
                out.addAll(List.of("", "**Exemplul " + ++e + ".** " + say(example.path("statement")), ""));
                numbered(out, example.path("steps"));
                out.addAll(List.of("", "**Răspuns:** " + say(example.path("answer"))));
            }
            out.add("");
        }
        out.addAll(List.of("## Greșeli frecvente", ""));
        json.path("mistakes").forEach(c -> out.add("- " + say(c)));
        out.addAll(List.of("", "## Fișă de recapitulare", ""));
        json.path("recap").forEach(c -> out.add("- " + say(c)));
        return String.join("\n", out).replaceAll("\n{3,}", "\n\n").strip() + "\n";
    }

    private static void numbered(List<String> out, JsonNode claims) {
        int i = 0;
        for (JsonNode claim : claims) {
            out.add(++i + ". " + say(claim));
        }
    }

    private static String say(JsonNode claim) {
        return NUMBERED.matcher(string(claim, "text").strip()).replaceFirst("");
    }

    static Lesson of(JsonNode draft) {
        return new Lesson(draft.path("lesson") instanceof ObjectNode lesson ? lesson : ModelJson.JSON.createObjectNode());
    }
}
