package ro.mathlms.gdpr;

import org.springframework.boot.LazyInitializationBeanFactoryPostProcessor;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import ro.mathlms.common.ExportSection;
import ro.mathlms.consent.ConsentPersonalData;
import ro.mathlms.content.ContentPersonalData;
import ro.mathlms.dailyproblem.DailyProblemPersonalData;
import ro.mathlms.digest.DigestPersonalData;
import ro.mathlms.feedback.FeedbackPersonalData;
import ro.mathlms.formulas.FormulaPersonalData;
import ro.mathlms.gamification.GamificationPersonalData;
import ro.mathlms.messaging.MessagingPersonalData;
import ro.mathlms.mistakes.MistakePersonalData;
import ro.mathlms.notification.NotificationPersonalData;
import ro.mathlms.push.PushPersonalData;
import ro.mathlms.quiz.QuizPersonalData;
import ro.mathlms.reports.ReportPersonalData;
import ro.mathlms.review.ReviewPersonalData;
import ro.mathlms.studyplan.StudyPlanPersonalData;
import ro.mathlms.tutor.TutorPersonalData;
import ro.mathlms.user.UserPersonalData;

import java.util.List;

/** The modules' real export sections over a test's mocks, in the {@code @Order} the app gives them. */
final class ExportSections {

    private ExportSections() {
    }

    static List<ExportSection> over(Object... collaborators) {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            // Lazy: the same classes declare the erasure steps, whose collaborators a test of the export does not have.
            context.addBeanFactoryPostProcessor(new LazyInitializationBeanFactoryPostProcessor());
            for (int i = 0; i < collaborators.length; i++) {
                context.getBeanFactory().registerSingleton("collaborator" + i, collaborators[i]);
            }
            context.register(ConsentPersonalData.class, ContentPersonalData.class, DailyProblemPersonalData.class, DigestPersonalData.class,
                    FeedbackPersonalData.class, FormulaPersonalData.class,
                    GamificationPersonalData.class, MessagingPersonalData.class, MistakePersonalData.class,
                    NotificationPersonalData.class, PushPersonalData.class, QuizPersonalData.class,
                    ReportPersonalData.class, ReviewPersonalData.class, StudyPlanPersonalData.class,
                    TutorPersonalData.class, UserPersonalData.class);
            context.refresh();
            return context.getBeanProvider(ExportSection.class).orderedStream().toList();
        }
    }
}
