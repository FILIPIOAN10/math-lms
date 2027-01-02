package ro.mathlms.lessonflow;

import org.bsc.langgraph4j.RunnableConfig;
import org.bsc.langgraph4j.checkpoint.AbstractCheckpointSaver;
import org.bsc.langgraph4j.checkpoint.Checkpoint;
import org.bsc.langgraph4j.action.InterruptionMetadata;
import org.bsc.langgraph4j.state.AgentState;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;

import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;

/**
 * Where the lesson flow keeps its state between steps: the last checkpoint of each chapter's run, as JSON in
 * {@code lesson_runs}. Written here rather than with LangGraph4j's own Postgres saver, which makes its own tables
 * outside Flyway and keeps every old state. The thread of a run is its chapter's id.
 */
@Component
class LessonCheckpoints extends AbstractCheckpointSaver {

    private static final TypeReference<Map<String, Object>> STATE = new TypeReference<>() {
    };

    private final JdbcTemplate jdbc;

    LessonCheckpoints(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private long chapter(RunnableConfig config) {
        return Long.parseLong(threadId(config));
    }

    @Override
    protected LinkedList<Checkpoint> loadCheckpoints(RunnableConfig config) {
        List<Checkpoint> last = jdbc.query("SELECT checkpoint_id, state, node_id, next_node_id FROM lesson_runs "
                        + "WHERE chapter_id = ? AND checkpoint_id IS NOT NULL",
                (rs, i) -> new Checkpoint(rs.getString(1), ModelJson.JSON.readValue(rs.getString(2), STATE),
                        rs.getString(3), rs.getString(4)), chapter(config));
        return new LinkedList<>(last);
    }

    @Override
    protected void insertedCheckpoint(RunnableConfig config, LinkedList<Checkpoint> checkpoints, Checkpoint checkpoint) {
        int kept = jdbc.update("UPDATE lesson_runs SET checkpoint_id = ?, state = ?, node_id = ?, next_node_id = ?, "
                        + "updated_at = now() WHERE chapter_id = ?", checkpoint.id(),
                ModelJson.JSON.writeValueAsString(checkpoint.state()), checkpoint.nodeId(), checkpoint.nextNodeId(),
                chapter(config));
        if (kept == 0) {
            throw new LessonFlowException(LessonGraph.NO_CHAPTER);
        }
    }

    @Override
    protected void updatedCheckpoint(RunnableConfig config, LinkedList<Checkpoint> checkpoints, Checkpoint checkpoint) {
        insertedCheckpoint(config, checkpoints, checkpoint);
    }

    /** The run reached its end: the state is not needed any more. */
    @Override
    protected Tag releaseCheckpoints(RunnableConfig config, LinkedList<Checkpoint> checkpoints, String message) {
        jdbc.update("UPDATE lesson_runs SET checkpoint_id = NULL, state = NULL, node_id = NULL, next_node_id = NULL, "
                + "updated_at = now() WHERE chapter_id = ?", chapter(config));
        return new Tag(threadId(config), checkpoints);
    }

    /** Ended runs are not kept. */
    @Override
    public Optional<Tag> tag(RunnableConfig config, Integer version) {
        return Optional.empty();
    }

    @Override
    public <S extends AgentState> CompletableFuture<InterruptionMetadata<S>> registerInterruption(
            RunnableConfig config, InterruptionMetadata<S> interruption) {
        return CompletableFuture.completedFuture(interruption); // the checkpoint before it says the same
    }

    /** After an error the state stays, for „Continuă”. */
    @Override
    protected Tag releaseCheckpointsOnError(RunnableConfig config, LinkedList<Checkpoint> checkpoints, Throwable error) {
        return new Tag(threadId(config), checkpoints);
    }
}
