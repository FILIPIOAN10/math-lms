package ro.mathlms.digest;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** The summary in words, the same in the bell and in the email. */
final class DigestText {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM", Locale.forLanguageTag("ro"));

    private DigestText() {
    }

    /** "1 - 7 decembrie" / "29 decembrie - 4 ianuarie". */
    static String week(WeeklyDigestDto d) {
        return week(d.weekStart(), d.weekEnd());
    }

    static String week(LocalDate start, LocalDate end) {
        boolean sameMonth = start.getMonth() == end.getMonth();
        return (sameMonth ? String.valueOf(start.getDayOfMonth()) : DAY.format(start)) + " - " + DAY.format(end);
    }

    /** The teacher's bell: "3 lucrări așteaptă corectare, 2 elevi fără nicio temă predată." */
    static String teacherHeadline(int toGrade, int withoutHomework) {
        String papers = toGrade == 0 ? "" : count(toGrade, "lucrare așteaptă", "lucrări așteaptă") + " corectare";
        String students = withoutHomework == 0 ? ""
                : count(withoutHomework, "elev", "elevi") + " fără nicio temă predată";
        return papers + (papers.isEmpty() || students.isEmpty() ? "" : ", ") + students + ".";
    }

    /** The teacher's email: a few lines per class, numbers only. */
    static String teacherLines(TeacherDigestDto d) {
        StringBuilder text = new StringBuilder("Bună!\n\nSăptămâna trecută (").append(week(d.weekStart(), d.weekEnd()))
                .append("), pe clase:\n");
        for (TeacherDigestDto.ClassWeek c : d.classes()) {
            text.append('\n').append(c.className()).append('\n');
            text.append("- ").append(c.toGrade() == 0 ? "nicio lucrare de corectat"
                    : count(c.toGrade(), "lucrare așteaptă", "lucrări așteaptă") + " corectare").append('\n');
            if (!c.noHomework().isEmpty()) {
                text.append("- ").append(count(c.noHomework().size(), "elev", "elevi")).append(" fără nicio temă predată\n");
            }
            if (c.weakest() != null) {
                text.append("- capitolul cel mai slab: ").append(c.weakest().title()).append(" (")
                        .append(c.weakest().percent()).append("%)\n");
            }
        }
        return text.toString().stripTrailing();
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
