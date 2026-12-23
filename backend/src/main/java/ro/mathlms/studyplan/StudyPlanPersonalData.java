package ro.mathlms.studyplan;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code studyplan} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class StudyPlanPersonalData {

    @Bean
    @Order(70)
    public ExportSection studyPlanExport(EnGoalService goals) {
        return (userId, archive) -> {
            archive.put("enGoal", goals.goal(userId)
                    .map(g -> new Target(g.target(), g.baseline(), g.setOn().toString()))
                    .orElse(null));
            archive.put("enEstimateHistory", goals.history(userId).stream()
                    .map(e -> new EstimateOfDay(e.day().toString(), e.grade(), e.low(), e.high()))
                    .toList());
            archive.put("studyPlanSteps", goals.stepsOf(userId).stream()
                    .map(s -> new PlanStep(s.chapterCode(), s.step(), s.doneAt().toString()))
                    .toList());
        };
    }

    @Bean
    @Order(50)
    public ErasureStep studyPlanErasure(EnGoalService goals) {
        // the EN target, the estimate day by day, the pins (V84), the steps done (V116)
        return erasure -> goals.eraseStudent(erasure.userId());
    }

    /** „Ținta la EN" (V84): the grade the student aims for, and their estimate on the day they set it. */
    record Target(double targetGrade, Double estimateWhenSet, String setOn) {
    }

    /** The estimated EN grade on one day (V84), as drawn on the plan's chart. */
    record EstimateOfDay(String day, double grade, double low, double high) {
    }

    /** A step of „Planul până la EN" the student did (V116): the chapter's code, the step, the last time. */
    record PlanStep(String chapterCode, String step, String doneAt) {
    }
}
