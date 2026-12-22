package ro.mathlms.enchapter;

/** Told the text of a written lesson when the teacher approves it: its formula blocks become formulas to save. */
public interface LessonFormulaSync {

    /** Runs in the approval's transaction. */
    void sync(Long chapterId, String markdown);
}
