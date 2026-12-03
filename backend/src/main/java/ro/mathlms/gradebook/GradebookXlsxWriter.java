package ro.mathlms.gradebook;

import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.StudentRow;
import ro.mathlms.gradebook.ClassGradebookService.TestColumn;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeFormatter;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * The gradebook as an Excel file (.xlsx), written by hand: an .xlsx is a zip of a few XML parts, and one sheet of
 * text and numbers needs nothing more - no Apache POI (tens of MB and its own CVEs) for it. The sheet: a title row,
 * the period, then the header (Elev, one column per test with its date, Media) frozen while scrolling, a row per
 * student with real numbers formatted 0.00 (Excel sums and sorts them), the per-test averages at the bottom.
 */
public final class GradebookXlsxWriter {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    // Styles (xl/styles.xml cellXfs): 0 plain, 1 bold, 2 number 0.00, 3 bold number 0.00, 4 bold title
    private static final int BOLD = 1;
    private static final int NUMBER = 2;
    private static final int BOLD_NUMBER = 3;
    private static final int TITLE = 4;

    private GradebookXlsxWriter() {
    }

    public static byte[] write(Gradebook book, String periodLabel) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            part(zip, "[Content_Types].xml", """
                    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                    <Default Extension="xml" ContentType="application/xml"/>
                    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                    <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
                    </Types>""");
            part(zip, "_rels/.rels", """
                    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                    </Relationships>""");
            part(zip, "xl/workbook.xml", """
                    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                    <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                    <sheets><sheet name="%s" sheetId="1" r:id="rId1"/></sheets>
                    </workbook>""".formatted(xml(sheetName(book.className()))));
            part(zip, "xl/_rels/workbook.xml.rels", """
                    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
                    </Relationships>""");
            part(zip, "xl/styles.xml", """
                    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                    <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                    <fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
                    <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
                    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
                    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
                    <cellXfs count="5">
                    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
                    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
                    <xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
                    <xf numFmtId="2" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
                    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
                    </cellXfs>
                    </styleSheet>""");
            part(zip, "xl/worksheets/sheet1.xml", sheet(book, periodLabel));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    /** Rows: 1 title, 2 period, 4 header (frozen), 5.. students, then the averages. */
    static String sheet(Gradebook book, String periodLabel) {
        int columns = book.tests().size() + 2;
        StringBuilder s = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                <sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
                <cols><col min="1" max="1" width="28" customWidth="1"/>""");
        s.append("<col min=\"2\" max=\"").append(columns).append("\" width=\"14\" customWidth=\"1\"/></cols><sheetData>");

        row(s, 1, cell(1, 1, text(book.className()), TITLE));
        row(s, 2, cell(1, 2, text(periodLabel), 0));

        StringBuilder header = new StringBuilder(cell(1, 4, text("Elev"), BOLD));
        for (int i = 0; i < book.tests().size(); i++) {
            TestColumn test = book.tests().get(i);
            String title = test.date() == null ? test.title() : test.title() + " (" + DAY.format(test.date()) + ")";
            header.append(cell(i + 2, 4, text(title), BOLD));
        }
        header.append(cell(columns, 4, text("Media"), BOLD));
        row(s, 4, header.toString());

        int r = 5;
        for (StudentRow student : book.students()) {
            StringBuilder cells = new StringBuilder(cell(1, r, text(student.fullName()), 0));
            for (int i = 0; i < student.grades().size(); i++) {
                cells.append(number(i + 2, r, student.grades().get(i), NUMBER));
            }
            cells.append(number(columns, r, ClassGradebookService.studentAverage(student), BOLD_NUMBER));
            row(s, r++, cells.toString());
        }
        StringBuilder averages = new StringBuilder(cell(1, r, text("Media testului"), BOLD));
        for (int i = 0; i < book.tests().size(); i++) {
            averages.append(number(i + 2, r, ClassGradebookService.testAverage(book, i), BOLD_NUMBER));
        }
        row(s, r, averages.toString());
        return s.append("</sheetData></worksheet>").toString();
    }

    private static void row(StringBuilder s, int r, String cells) {
        s.append("<row r=\"").append(r).append("\">").append(cells).append("</row>");
    }

    private static String number(int col, int row, BigDecimal value, int style) {
        if (value == null) {
            return "";
        }
        return "<c r=\"" + ref(col, row) + "\" s=\"" + style + "\"><v>" + value.toPlainString() + "</v></c>";
    }

    private static String cell(int col, int row, String inline, int style) {
        return "<c r=\"" + ref(col, row) + "\" s=\"" + style + "\" t=\"inlineStr\">" + inline + "</c>";
    }

    private static String text(String value) {
        return "<is><t xml:space=\"preserve\">" + xml(value == null ? "" : value) + "</t></is>";
    }

    /** "A1", "AB12": the column in letters (1 = A). */
    static String ref(int col, int row) {
        StringBuilder letters = new StringBuilder();
        for (int c = col; c > 0; c = (c - 1) / 26) {
            letters.insert(0, (char) ('A' + (c - 1) % 26));
        }
        return letters.toString() + row;
    }

    /** Excel's rules for a sheet name: at most 31 characters, none of []:*?/\ . */
    static String sheetName(String className) {
        String clean = className.replaceAll("[\\[\\]:*?/\\\\]", " ").strip();
        if (clean.isEmpty()) {
            clean = "Note";
        }
        return clean.length() > 31 ? clean.substring(0, 31) : clean;
    }

    /** Text safe inside XML; control characters XML 1.0 forbids are dropped. */
    static String xml(String value) {
        StringBuilder out = new StringBuilder(value.length());
        for (char ch : value.toCharArray()) {
            switch (ch) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                default -> {
                    if (ch >= 0x20 || ch == '\t' || ch == '\n' || ch == '\r') {
                        out.append(ch);
                    }
                }
            }
        }
        return out.toString();
    }

    private static void part(ZipOutputStream zip, String name, String content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content.strip().getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }
}
