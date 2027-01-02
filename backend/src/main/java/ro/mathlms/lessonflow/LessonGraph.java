package ro.mathlms.lessonflow;

import org.bsc.langgraph4j.CompileConfig;
import org.bsc.langgraph4j.CompiledGraph;
import org.bsc.langgraph4j.GraphInput;
import org.bsc.langgraph4j.GraphStateException;
import org.bsc.langgraph4j.RunnableConfig;
import org.bsc.langgraph4j.StateGraph;
import org.springframework.stereotype.Component;
import ro.mathlms.aiusage.AiUsageService;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.lessonflow.LessonCheck.Colour;
import ro.mathlms.lessonflow.LessonCheck.Finding;
import tools.jackson.databind.JsonNode;

import java.util.List;
import java.util.Map;

import static org.bsc.langgraph4j.GraphDefinition.END;
import static org.bsc.langgraph4j.GraphDefinition.START;
import static org.bsc.langgraph4j.action.AsyncEdgeAction.edge_async;
import static org.bsc.langgraph4j.action.AsyncNodeAction.node_async;

/**
 * The lesson flow, as a graph (LangGraph4j):
 *
 * <pre>
 * write → check → [red claims, corrections left] → write
 *               → save → (waits here) teacher → [asked for changes] → write
 *                                             → [approved] → end
 * </pre>
 *
 * After every step the state is kept ({@link LessonCheckpoints}), so a run stopped by an error or a restart goes on
 * from the step that failed, and the wait for the teacher may last for days. The flow never approves and never shows a
 * lesson to students: that stays the teacher's own click ({@code EnChapterWrittenLessonService}).
 */
@Component
class LessonGraph {

    static final String WRITE = "write";
    static final String CHECK = "check";
    static final String SAVE = "save";
    static final String TEACHER = "teacher";

    static final String LIMIT = "S-a atins limita de azi pentru lecții scrise cu AI. Continuă mâine: pașii făcuți rămân.";
    static final String CORRECTED_MEANWHILE = "Ai corectat între timp textul lecției, așa că a rămas textul tău.";
    static final String NO_CHAPTER = "Capitolul nu mai există.";

    private final LessonStore store;
    private final LessonModel model;
    private final AiUsageService usage;
    private final LessonFlowProperties properties;
    private final CompiledGraph<LessonState> graph;

    LessonGraph(LessonStore store, LessonModel model, AiUsageService usage, LessonFlowProperties properties,
                LessonCheckpoints checkpoints) throws GraphStateException {
        this.store = store;
        this.model = model;
        this.usage = usage;
        this.properties = properties;
        this.graph = new StateGraph<>(LessonState::new)
                .addNode(WRITE, node_async(this::write))
                .addNode(CHECK, node_async(this::check))
                .addNode(SAVE, node_async(this::save))
                .addNode(TEACHER, node_async(state -> Map.of()))
                .addEdge(START, WRITE)
                .addEdge(WRITE, CHECK)
                .addConditionalEdges(CHECK, edge_async(this::afterCheck), Map.of(WRITE, WRITE, SAVE, SAVE))
                .addEdge(SAVE, TEACHER)
                .addConditionalEdges(TEACHER, edge_async(state -> state.text(LessonState.REMARKS).isBlank() ? END : WRITE),
                        Map.of(WRITE, WRITE, END, END))
                .compile(CompileConfig.builder().checkpointSaver(checkpoints).interruptBefore(TEACHER).build());
    }

    /** Runs until the teacher's turn. */
    void start(long chapterId) {
        run(chapterId, GraphInput.args(Map.of(LessonState.CHAPTER, String.valueOf(chapterId))));
    }

    /** Goes on from the last step that finished, until the teacher's turn or the end. */
    void resume(long chapterId, Map<String, Object> changes) {
        run(chapterId, GraphInput.resume(changes));
    }

    private void run(long chapterId, GraphInput input) {
        graph.invoke(input, RunnableConfig.builder().threadId(String.valueOf(chapterId)).build());
    }

    private Map<String, Object> write(LessonState state) throws ExtractionException {
        LessonMaterial material = material(state);
        String last = state.text(LessonState.LESSON);
        String remarks = state.text(LessonState.REMARKS);
        LessonModel.Answer answer;
        int corrections = 0;
        if (last.isEmpty()) {
            answer = ask(LessonPrompts.WRITE, LessonPrompts.write(material), LessonPrompts.LESSON_SCHEMA);
        } else {
            Lesson lesson = lesson(state);
            answer = ask(LessonPrompts.CORRECT, LessonPrompts.correct(material, lesson.json(), findings(state, material), remarks),
                    LessonPrompts.LESSON_SCHEMA);
            // The teacher's own request is not one of the automatic corrections: after it they start over.
            corrections = remarks.isBlank() ? state.corrections() + 1 : 0;
        }
        return Map.of(LessonState.LESSON, answer.json().toString(), LessonState.MODEL, answer.model(),
                LessonState.REMARKS, "", LessonState.CORRECTIONS, String.valueOf(corrections));
    }

    private Map<String, Object> check(LessonState state) throws ExtractionException {
        LessonModel.Answer review = ask(LessonPrompts.REVIEW, LessonPrompts.review(material(state), lesson(state)),
                LessonPrompts.REVIEW_SCHEMA);
        return Map.of(LessonState.REVIEW, review.json().toString());
    }

    private String afterCheck(LessonState state) {
        boolean red = LessonStore.count(findings(state, material(state)), Colour.RED) > 0;
        return red && state.corrections() < properties.corrections() ? WRITE : SAVE;
    }

    private Map<String, Object> save(LessonState state) {
        LessonMaterial material = material(state);
        if (!store.save(material, lesson(state), findings(state, material), state.text(LessonState.MODEL))) {
            throw new LessonFlowException(CORRECTED_MEANWHILE);
        }
        return Map.of();
    }

    private LessonModel.Answer ask(String system, String text, String schema) throws ExtractionException {
        if (usage.callsToday(GeminiLessonModel.FEATURE) >= properties.dailyCallLimit()) {
            throw new LessonFlowException(LIMIT);
        }
        return model.ask(system, text, schema);
    }

    private LessonMaterial material(LessonState state) {
        return store.chapter(state.chapter()).map(store::material)
                .orElseThrow(() -> new LessonFlowException(NO_CHAPTER));
    }

    private static Lesson lesson(LessonState state) {
        return new Lesson(ModelJson.JSON.readTree(state.text(LessonState.LESSON)));
    }

    private static List<Finding> findings(LessonState state, LessonMaterial material) {
        JsonNode review = ModelJson.JSON.readTree(state.text(LessonState.REVIEW));
        return LessonCheck.check(lesson(state), material, review);
    }
}
