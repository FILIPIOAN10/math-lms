package ro.mathlms.lessonflow;

import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Whether the two sides of a computation the model wrote are equal: numbers, {@code + - * / ** ^}, brackets,
 * {@code sqrt Abs Rational pi} and one-letter variables. Worked out with numbers: with variables, at several values of
 * each, negative ones too, so an equality that fails at one of them is wrong; values where a side does not exist
 * (a root of a negative number, a division by zero) say nothing. Nothing is run as code, and no power can hang it.
 */
final class MathCheck {

    enum Result { OK, WRONG, UNPARSABLE }

    private static final int MAX_LENGTH = 300;
    private static final int TRIES = 24;
    private static final int ENOUGH = 3;
    private static final double TOLERANCE = 1e-9;
    private static final double RELATIVE = 1e-12;
    private static final Pattern VARIABLE = Pattern.compile("(?<![A-Za-z0-9_])[A-Za-z][0-9]?(?![A-Za-z0-9_])");

    private MathCheck() {
    }

    static Result equal(String lhs, String rhs) {
        if (lhs == null || rhs == null || lhs.length() > MAX_LENGTH || rhs.length() > MAX_LENGTH) {
            return Result.UNPARSABLE;
        }
        Map<String, Double> variables = new TreeMap<>();
        for (Matcher m = VARIABLE.matcher(lhs + " " + rhs); m.find(); ) {
            variables.put(m.group(), 0.0);
        }
        int compared = 0;
        try {
            for (int i = 0; i < (variables.isEmpty() ? 1 : TRIES); i++) {
                int shift = 0;
                for (Map.Entry<String, Double> variable : variables.entrySet()) {
                    variable.setValue(value(i, shift++));
                }
                double x = new Reader(lhs, variables).read();
                double y = new Reader(rhs, variables).read();
                if (Double.isFinite(x) && Double.isFinite(y)) {
                    compared++;
                    if (Math.abs(x - y) > TOLERANCE + RELATIVE * Math.max(Math.abs(x), Math.abs(y))) {
                        return Result.WRONG;
                    }
                }
            }
        } catch (IllegalArgumentException notPlainMath) {
            return Result.UNPARSABLE;
        }
        return compared >= (variables.isEmpty() ? 1 : ENOUGH) ? Result.OK : Result.UNPARSABLE;
    }

    /** Spread over (-4, 4) with no simple fraction among them; the first tries are all positive, for roots. */
    private static double value(int attempt, int shift) {
        double spread = (attempt * 0.6180339887 + (shift + 1) * 0.7548776662 + 0.1234567) % 1.0;
        return attempt < TRIES / 2 ? 0.3 + 3.7 * spread : 8 * spread - 4;
    }

    /** Sums of products of signed powers, as Python reads them: a sign is weaker than a power on its right. */
    private static final class Reader {
        private final String text;
        private final Map<String, Double> variables;
        private int at;
        private int depth;

        Reader(String text, Map<String, Double> variables) {
            this.text = text;
            this.variables = variables;
        }

        double read() {
            double value = sum();
            if (peek() != 0) {
                throw new IllegalArgumentException("text left over");
            }
            return value;
        }

        private char peek() {
            while (at < text.length() && Character.isWhitespace(text.charAt(at))) {
                at++;
            }
            return at < text.length() ? text.charAt(at) : 0;
        }

        private boolean take(String symbol) {
            peek();
            if (!text.startsWith(symbol, at)) {
                return false;
            }
            at += symbol.length();
            return true;
        }

        private void expect(String symbol) {
            if (!take(symbol)) {
                throw new IllegalArgumentException(symbol + " expected");
            }
        }

        private double sum() {
            if (++depth > 60) {
                throw new IllegalArgumentException("too deep");
            }
            double value = product();
            while (true) {
                if (take("+")) {
                    value += product();
                } else if (take("-")) {
                    value -= product();
                } else {
                    depth--;
                    return value;
                }
            }
        }

        private double product() {
            double value = signed();
            while (true) {
                if (take("*")) {
                    value *= signed();
                } else if (take("/")) {
                    value /= signed();
                } else {
                    return value;
                }
            }
        }

        private double signed() {
            if (++depth > 60) {
                throw new IllegalArgumentException("too deep");
            }
            double value = take("-") ? -signed() : take("+") ? signed() : power();
            depth--;
            return value;
        }

        private double power() {
            double base = single();
            return take("**") || take("^") ? Math.pow(base, signed()) : base;
        }

        private double single() {
            char c = peek();
            if (take("(")) {
                double value = sum();
                expect(")");
                return value;
            }
            int start = at;
            if (Character.isDigit(c) || c == '.') {
                while (at < text.length() && (Character.isDigit(text.charAt(at)) || text.charAt(at) == '.')) {
                    at++;
                }
                return Double.parseDouble(text.substring(start, at)); // NumberFormatException is an IllegalArgument too
            }
            while (at < text.length() && (Character.isLetterOrDigit(text.charAt(at)) || text.charAt(at) == '_')) {
                at++;
            }
            String name = text.substring(start, at);
            if (variables.containsKey(name)) {
                return variables.get(name);
            }
            return switch (name) {
                case "pi" -> Math.PI;
                case "sqrt" -> Math.sqrt(argument());
                case "Abs" -> Math.abs(argument());
                case "Rational" -> {
                    expect("(");
                    double top = sum();
                    expect(",");
                    double bottom = sum();
                    expect(")");
                    yield top / bottom;
                }
                default -> throw new IllegalArgumentException("unknown name");
            };
        }

        private double argument() {
            expect("(");
            double value = sum();
            expect(")");
            return value;
        }
    }
}
