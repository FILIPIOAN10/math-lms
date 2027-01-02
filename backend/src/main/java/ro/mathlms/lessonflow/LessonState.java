package ro.mathlms.lessonflow;

import org.bsc.langgraph4j.state.AgentState;

import java.util.Map;

/**
 * What the flow carries from one step to the next and keeps in the database between them. Only strings and whole
 * numbers, so the checkpoint is plain JSON.
 */
class LessonState extends AgentState {

    static final String CHAPTER = "chapter";
    /** The lesson the model wrote, as JSON; missing until the first one is written. */
    static final String LESSON = "lesson";
    static final String MODEL = "model";
    /** The reviewer's answer, as JSON. */
    static final String REVIEW = "review";
    /** What the teacher asked to be changed; "" when there is nothing (more) to change. */
    static final String REMARKS = "remarks";
    /** How many times this draft was sent back for its red claims. */
    static final String CORRECTIONS = "corrections";

    LessonState(Map<String, Object> data) {
        super(data);
    }

    long chapter() {
        return Long.parseLong(text(CHAPTER));
    }

    String text(String key) {
        return this.<Object>value(key).map(Object::toString).orElse("");
    }

    int corrections() {
        String said = text(CORRECTIONS);
        return said.isEmpty() ? 0 : Integer.parseInt(said);
    }
}
