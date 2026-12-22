package ro.mathlms.formulas;

import org.springframework.stereotype.Component;
import ro.mathlms.enchapter.LessonFormulaSync;

@Component
class FormulaSheetLessonSync implements LessonFormulaSync {

    private final FormulaSheetService formulas;

    FormulaSheetLessonSync(FormulaSheetService formulas) {
        this.formulas = formulas;
    }

    @Override
    public void sync(Long chapterId, String markdown) {
        formulas.syncLesson(chapterId, markdown);
    }
}
