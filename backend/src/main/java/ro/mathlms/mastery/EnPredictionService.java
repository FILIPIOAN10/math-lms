package ro.mathlms.mastery;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.user.User;

import java.util.Map;

/** „Ce notă iei la EN?": the student's EN map ({@link EnMasteryService}) turned into an estimated grade. */
@Service
public class EnPredictionService {

    private final EnMasteryService masteryService;

    public EnPredictionService(EnMasteryService masteryService) {
        this.masteryService = masteryService;
    }

    @Transactional(readOnly = true)
    public EnPrediction predict(User student) {
        return EnPredictionCalculator.predict(masteryService.forStudent(student), examPoints());
    }

    /** Paper points per EN chapter code, from the places on the paper as the admin linked them. */
    @Transactional(readOnly = true)
    public Map<String, Double> examPoints() {
        return masteryService.examPoints();
    }
}
