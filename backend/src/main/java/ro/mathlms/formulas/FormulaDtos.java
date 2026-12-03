package ro.mathlms.formulas;

import java.time.LocalDate;
import java.util.List;

/** Fișa mea de formule (6.5): what travels between the pages and the server. */
public final class FormulaDtos {

    private FormulaDtos() {
    }

    /** A formula marked in a lesson. */
    public record FormulaDto(Long id, Long chapterId, String chapterCode, String chapterTitle, String slug, String name,
                             String latex) {
    }

    /** One row of a student's sheet; {@code own} = written by the student (no lesson formula behind it). */
    public record EntryDto(Long id, Long formulaId, String slug, Long chapterId, String chapterCode, String chapterTitle,
                           String name, String latex, String note, int position, int box, LocalDate dueOn, boolean own) {
    }

    /** The sheet, in the student's order; {@code dueToday} = cards for „Repetă”; {@code classSheet} = recommended ones. */
    public record SheetDto(List<EntryDto> entries, int dueToday, int classSheet) {
    }

    /**
     * Either a lesson formula ({@code formulaId}, or {@code chapterId} + {@code slug} as written in the lesson) or the
     * student's own ({@code name} + {@code latex}, optionally under {@code chapterId}).
     */
    public record AddRequest(Long formulaId, Long chapterId, String slug, String name, String latex, String note) {
    }

    public record NoteRequest(String note) {
    }

    public record DrillAnswer(boolean known) {
    }

    public record CopyResult(int added) {
    }
}
