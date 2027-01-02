package ro.mathlms.lessonflow;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import ro.mathlms.lessonflow.MathCheck.Result;

import static org.assertj.core.api.Assertions.assertThat;

class MathCheckTest {

    @ParameterizedTest
    @CsvSource(delimiter = ';', value = {
            "2*3 - 4; 2; OK",
            "2*3 - 4; 3; WRONG",
            "1/3 + 1/6; Rational(1,2); OK",
            "-2**2; -4; OK",                         // the power is stronger than the sign on its left
            "2**-1; 0.5; OK",
            "2^3^2; 512; OK",
            "sqrt(12); 2*sqrt(3); OK",
            "sqrt(2); 1.41; WRONG",
            "pi*3**2; 9*pi; OK",
            "(a + b)**2; a**2 + 2*a*b + b**2; OK",
            "(a + b)**2; a**2 + b**2; WRONG",
            "x1 + x1; 2*x1; OK",
            "sqrt(x**2); x; WRONG",                  // only for x >= 0
            "sqrt(x**2); Abs(x); OK",
            "(x**2 - 1)/(x - 1); x + 1; OK",
            "1000000; 1000001; WRONG",
            "1/0; 1/0; UNPARSABLE",
            "sqrt(-1); sqrt(-1); UNPARSABLE",
            "2x; 2*x; UNPARSABLE",
            "sin(x); sin(x); UNPARSABLE",
            "__import__('os'); 1; UNPARSABLE",
            "'' ; 1; UNPARSABLE"})
    void tellsEqualFromWrongFromWhatItCannotRead(String lhs, String rhs, Result expected) {
        assertThat(MathCheck.equal(lhs, rhs)).isEqualTo(expected);
    }

    @Test
    @Timeout(2)
    void nothingHangsIt() {
        assertThat(MathCheck.equal("9**9**9", "1")).isEqualTo(Result.UNPARSABLE);
        assertThat(MathCheck.equal("(".repeat(290), "1")).isEqualTo(Result.UNPARSABLE);
        assertThat(MathCheck.equal("-".repeat(290) + "1", "1")).isEqualTo(Result.UNPARSABLE);
        assertThat(MathCheck.equal("1+".repeat(200) + "1", "201")).isEqualTo(Result.UNPARSABLE);
    }
}
