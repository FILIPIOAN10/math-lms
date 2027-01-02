package ro.mathlms.tutor;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ro.mathlms.tutor.TutorClient.IndexReport;

/**
 * Who keeps the tutor's two indexes up to date ({@code app.tutor.index-engine}): {@code java}, this backend, or
 * {@code python}, the tutor service as before. They write the same rows, so switching needs no re-index. {@code python}
 * is the one to use when the service answers with another provider than Gemini.
 */
@Component
public class TutorIndexes {

    public enum Engine { JAVA, PYTHON }

    private final Engine engine;
    private final TutorClient client;
    private final SimilarIndexer similar;
    private final LessonIndexer lessons;

    public TutorIndexes(@Value("${app.tutor.index-engine:java}") Engine engine, TutorClient client,
                        SimilarIndexer similar, LessonIndexer lessons) {
        this.engine = engine;
        this.client = client;
        this.similar = similar;
        this.lessons = lessons;
    }

    /** „Dă-mi una asemănătoare": the statements that are new or changed since the last run. */
    public IndexReport indexSimilar() {
        return engine == Engine.JAVA ? similar.run() : client.indexSimilar();
    }

    /** The approved and shown chapter lessons (only what changed). */
    public IndexReport indexLessons() {
        return engine == Engine.JAVA ? lessons.run() : client.indexLessons();
    }
}
