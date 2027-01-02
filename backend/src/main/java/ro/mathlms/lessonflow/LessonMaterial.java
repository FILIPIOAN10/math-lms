package ro.mathlms.lessonflow;

import java.util.List;

/** All a lesson may be written from: the chapter, its sources in book order, and the list of the EN chapters. */
record LessonMaterial(Chapter chapter, List<Source> sources, List<Chapter> chapters) {

    record Chapter(long id, String code, String title) {
    }

    /**
     * {@code id}: what the lesson cites ("EN-12", "MAN-40", "EX-3", "NOTE-11"); {@code label}: where it is, for the
     * teacher ("Culegere EN, pagina 108").
     */
    record Source(String id, String kind, String label, String text) {
    }
}
