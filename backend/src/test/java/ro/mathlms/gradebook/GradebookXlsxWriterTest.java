package ro.mathlms.gradebook;

import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.StudentRow;
import ro.mathlms.gradebook.ClassGradebookService.TestColumn;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;

class GradebookXlsxWriterTest {

    private static StudentRow student(long id, String name, String... grades) {
        return new StudentRow(id, name, Arrays.stream(grades).map(v -> v == null ? null : new BigDecimal(v)).toList());
    }

    private static Map<String, String> unzip(byte[] xlsx) throws Exception {
        Map<String, String> parts = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(xlsx), StandardCharsets.UTF_8)) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                parts.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        return parts;
    }

    private static Document parse(String xml) throws Exception {
        var factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        return factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
    }

    /** Each cell by its reference ("B5"): inline text or the number as written, with its style. */
    private static Map<String, String[]> cells(Document sheet) {
        Map<String, String[]> out = new HashMap<>();
        NodeList cs = sheet.getElementsByTagNameNS("*", "c");
        for (int i = 0; i < cs.getLength(); i++) {
            Element c = (Element) cs.item(i);
            NodeList t = c.getElementsByTagNameNS("*", "t");
            NodeList v = c.getElementsByTagNameNS("*", "v");
            String value = t.getLength() > 0 ? t.item(0).getTextContent() : v.item(0).getTextContent();
            out.put(c.getAttribute("r"), new String[]{value, c.getAttribute("s"), c.getAttribute("t")});
        }
        return out;
    }

    private final Gradebook book = new Gradebook("8A & prieteni",
            List.of(new TestColumn(1L, "Fracții <1>", 10, LocalDate.of(2026, 10, 5)), new TestColumn(2L, "Ecuații", 10)),
            List.of(student(1, "Ana \"Pop\"", "8.50", "9"), student(2, "Dan", "7", null)));

    @Test
    void aValidPackageWithEveryPartWellFormed() throws Exception {
        Map<String, String> parts = unzip(GradebookXlsxWriter.write(book, "Semestrul I"));

        assertThat(parts).containsOnlyKeys("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml",
                "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml");
        for (String xml : parts.values()) {
            parse(xml); // throws on anything not well formed (an unescaped & or <)
        }
        assertThat(parse(parts.get("xl/workbook.xml")).getElementsByTagNameNS("*", "sheet").item(0)
                .getAttributes().getNamedItem("name").getTextContent()).isEqualTo("8A & prieteni");
    }

    @Test
    void titlePeriodHeaderStudentsAndAverages() throws Exception {
        Document sheet = parse(unzip(GradebookXlsxWriter.write(book, "Semestrul I")).get("xl/worksheets/sheet1.xml"));
        Map<String, String[]> c = cells(sheet);

        assertThat(c.get("A1")[0]).isEqualTo("8A & prieteni");
        assertThat(c.get("A2")[0]).isEqualTo("Semestrul I");
        assertThat(c.get("A4")[0]).isEqualTo("Elev");
        assertThat(c.get("B4")[0]).isEqualTo("Fracții <1> (05.10.2026)");
        assertThat(c.get("C4")[0]).isEqualTo("Ecuații");
        assertThat(c.get("D4")[0]).isEqualTo("Media");

        assertThat(c.get("A5")[0]).isEqualTo("Ana \"Pop\"");
        assertThat(c.get("B5")).containsExactly("8.50", "2", ""); // a real number, formatted 0.00
        assertThat(c.get("D5")).containsExactly("8.75", "3", "");
        assertThat(c).doesNotContainKey("C6"); // Dan has no grade at Ecuații: an empty cell, not a 0

        assertThat(c.get("A7")[0]).isEqualTo("Media testului");
        assertThat(c.get("B7")[0]).isEqualTo("7.75");
        assertThat(c.get("C7")[0]).isEqualTo("9.00");
    }

    @Test
    void theHeaderIsFrozen() throws Exception {
        String sheet = unzip(GradebookXlsxWriter.write(book, "x")).get("xl/worksheets/sheet1.xml");
        assertThat(sheet).contains("ySplit=\"4\"", "state=\"frozen\"");
    }

    @Test
    void columnLettersGoPastZ() {
        assertThat(GradebookXlsxWriter.ref(1, 1)).isEqualTo("A1");
        assertThat(GradebookXlsxWriter.ref(26, 3)).isEqualTo("Z3");
        assertThat(GradebookXlsxWriter.ref(27, 3)).isEqualTo("AA3");
        assertThat(GradebookXlsxWriter.ref(28, 10)).isEqualTo("AB10");
        assertThat(GradebookXlsxWriter.ref(703, 1)).isEqualTo("AAA1");
    }

    @Test
    void sheetNameFollowsExcelsRules() {
        assertThat(GradebookXlsxWriter.sheetName("8A/B: [seara]?")).isEqualTo("8A B   seara");
        assertThat(GradebookXlsxWriter.sheetName("   ")).isEqualTo("Note");
        assertThat(GradebookXlsxWriter.sheetName("x".repeat(40))).hasSize(31);
    }

    @Test
    void xmlEscapesAndDropsForbiddenControlCharacters() {
        assertThat(GradebookXlsxWriter.xml("a<b>&\"c\"\u0001\td")).isEqualTo("a&lt;b&gt;&amp;&quot;c&quot;\td");
    }
}
