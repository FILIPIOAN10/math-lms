package ro.mathlms.enchapter;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class EnChapterTreeTest {

    private static EnChapter page(long id, Long parentId, String code) {
        EnChapter chapter = new EnChapter(code, "Titlu " + code, EnArea.ALGEBRA, (int) id, null);
        ReflectionTestUtils.setField(chapter, "id", id);
        chapter.placeIn(parentId, null);
        return chapter;
    }

    // A1 > A1.1 > A1.1.a, A1 > A1.2; A2 on its own
    private final EnChapter a1 = page(1, null, "A1");
    private final EnChapter a11 = page(2, 1L, "A11");
    private final EnChapter a11a = page(3, 2L, "A11a");
    private final EnChapter a12 = page(4, 1L, "A12");
    private final EnChapter a2 = page(5, null, "A2");
    private final EnChapterTree tree = new EnChapterTree(List.of(a1, a11, a11a, a12, a2));

    @Test
    void rootsAndChildrenKeepThePositionOrder() {
        assertThat(tree.roots()).containsExactly(a1, a2);
        assertThat(tree.childrenOf(a1)).containsExactly(a11, a12);
        assertThat(tree.childrenOf(a2)).isEmpty();
    }

    @Test
    void parentRootAndDepth() {
        assertThat(tree.parentOf(a11a)).isEqualTo(a11);
        assertThat(tree.parentOf(a1)).isNull();
        assertThat(tree.rootOf(a11a)).isEqualTo(a1);
        assertThat(tree.rootOf(a2)).isEqualTo(a2);
        assertThat(tree.depthOf(a1)).isZero();
        assertThat(tree.depthOf(a11)).isEqualTo(1);
        assertThat(tree.depthOf(a11a)).isEqualTo(2);
    }

    @Test
    void heightCountsTheLevelsUnder() {
        assertThat(tree.heightOf(a1)).isEqualTo(2);
        assertThat(tree.heightOf(a11)).isEqualTo(1);
        assertThat(tree.heightOf(a12)).isZero();
    }

    @Test
    void descendantsComeInBookOrderASectionBeforeItsPoints() {
        assertThat(tree.descendantsOf(a1)).containsExactly(a11, a11a, a12);
        assertThat(tree.descendantsOf(a11a)).isEmpty();
    }

    @Test
    void selfOrAncestor() {
        assertThat(tree.isSelfOrAncestor(a1, a11a)).isTrue();
        assertThat(tree.isSelfOrAncestor(a11a, a11a)).isTrue();
        assertThat(tree.isSelfOrAncestor(a12, a11a)).isFalse();
        assertThat(tree.isSelfOrAncestor(a11a, a1)).isFalse();
    }

    @Test
    void aMissingParentCountsAsNoParentSoThePageIsNeverHidden() {
        EnChapter orphan = page(9, 99L, "G1");
        EnChapterTree withOrphan = new EnChapterTree(List.of(a1, orphan));

        assertThat(withOrphan.roots()).containsExactly(a1, orphan);
        assertThat(withOrphan.rootOf(orphan)).isEqualTo(orphan);
        assertThat(withOrphan.depthOf(orphan)).isZero();
    }

    @Test
    void aCycleInBadDataDoesNotLoopForever() {
        EnChapter x = page(20, 21L, "X");
        EnChapter y = page(21, 20L, "Y");
        EnChapterTree cyclic = new EnChapterTree(List.of(x, y));

        assertThat(cyclic.depthOf(x)).isLessThanOrEqualTo(EnChapterTree.MAX_DEPTH + 2);
        assertThat(cyclic.heightOf(x)).isLessThanOrEqualTo(EnChapterTree.MAX_DEPTH + 2);
        assertThat(cyclic.descendantsOf(x)).hasSizeLessThanOrEqualTo(EnChapterTree.MAX_DEPTH + 2);
        cyclic.rootOf(x); // returns, whatever it returns
        assertThat(cyclic.isSelfOrAncestor(page(30, null, "Z"), x)).isFalse();
    }
}
