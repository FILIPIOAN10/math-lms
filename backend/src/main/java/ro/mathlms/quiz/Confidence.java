package ro.mathlms.quiz;

/**
 * How sure the student says they are of an answer: tapped before "Verifică" in the daily review (V68), and next to a
 * grilă of a test with no timer, such as most homework (V117). Optional and never graded. In the review a right answer
 * given as a {@link #GUESS} does not move the card up a box, and the {@link #SURE} ones feed the student's calibration
 * line. On a test it only reaches the teacher's statistics: a wrong option chosen "Știu sigur" is a real misconception,
 * a right one chosen "Am ghicit" is luck.
 */
public enum Confidence {
    GUESS,
    THINK,
    SURE
}
