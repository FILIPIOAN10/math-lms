package ro.mathlms.lessonflow;

/** Why a run stopped, in words for the teacher. */
class LessonFlowException extends RuntimeException {

    LessonFlowException(String message) {
        super(message);
    }
}
