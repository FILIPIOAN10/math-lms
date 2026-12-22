package ro.mathlms.quiz;

import org.springframework.stereotype.Component;
import ro.mathlms.content.ClassTestRemoval;

@Component
class QuizClassTestRemoval implements ClassTestRemoval {

    private final QuizAdminService quizzes;

    QuizClassTestRemoval(QuizAdminService quizzes) {
        this.quizzes = quizzes;
    }

    @Override
    public void remove(Long quizId, boolean evenWhileWritten) {
        quizzes.deleteQuiz(quizId, true, evenWhileWritten);
    }
}
