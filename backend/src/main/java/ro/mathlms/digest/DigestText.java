package ro.mathlms.digest;

import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** The summary in words, the same in the bell and in the email. */
final class DigestText {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM", Locale.forLanguageTag("ro"));

    private DigestText() {
    }

    /** "1 - 7 decembrie" / "29 decembrie - 4 ianuarie". */
    static String week(WeeklyDigestDto d) {
        boolean sameMonth = d.weekStart().getMonth() == d.weekEnd().getMonth();
        return (sameMonth ? String.valueOf(d.weekStart().getDayOfMonth()) : DAY.format(d.weekStart()))
                + " - " + DAY.format(d.weekEnd());
    }

    /** One line: "42 de întrebări, 2 teste predate, 3 zile cu lucru." */
    static String headline(WeeklyDigestDto d) {
        if (d.quiet()) {
            return "Nicio întrebare și niciun test săptămâna trecută.";
        }
        return count(d.questions(), "întrebare", "întrebări") + ", "
                + count(d.testsHandedIn(), "test predat", "teste predate") + ", "
                + count(d.activeDays(), "zi cu lucru", "zile cu lucru") + ".";
    }

    /** The email's lines. */
    static String lines(WeeklyDigestDto d, boolean forParent) {
        StringBuilder text = new StringBuilder(forParent ? "Bună!\n\nSăptămâna lui " + d.studentName() : "Salut, "
                + d.studentName() + "!\n\nSăptămâna ta").append(" (").append(week(d)).append("):\n");
        text.append("- ").append(headline(d)).append('\n');
        if (d.minutes() > 0) {
            text.append("- cam ").append(count(d.minutes(), "minut", "minute")).append(" de lucru\n");
        }
        for (WeeklyDigestDto.Grade g : d.grades()) {
            text.append("- nota la „").append(g.quizTitle()).append("”: ").append(g.score()).append(" / ")
                    .append(g.maxScore()).append(" p\n");
        }
        for (String badge : d.badges()) {
            text.append("- insignă nouă: ").append(badge).append('\n');
        }
        if (d.homeworkMissed() > 0) {
            text.append("- ").append(count(d.homeworkMissed(), "temă nepredată", "teme nepredate")).append(" la termen\n");
        }
        if (d.streak() > 0) {
            text.append("- seria la recapitulare: ").append(count(d.streak(), "zi", "zile")).append('\n');
        }
        return text.toString().stripTrailing();
    }

    /** Romanian plural: 1 întrebare, 2 întrebări, 20 de întrebări. */
    static String count(int n, String one, String many) {
        if (n == 1) {
            return "1 " + one;
        }
        int rest = n % 100;
        return n + (n != 0 && (rest == 0 || rest >= 20) ? " de " : " ") + many;
    }
}
