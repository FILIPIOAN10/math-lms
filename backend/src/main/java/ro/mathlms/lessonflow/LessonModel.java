package ro.mathlms.lessonflow;

import ro.mathlms.ingest.ExtractionException;
import tools.jackson.databind.node.ObjectNode;

/** The strong model, asked for one JSON answer: {@link GeminiLessonModel}, or made-up answers in tests. */
interface LessonModel {

    record Answer(ObjectNode json, String model) {
    }

    Answer ask(String system, String text, String schema) throws ExtractionException;
}
