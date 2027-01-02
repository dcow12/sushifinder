package sushifinder.audit;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Strict JSON with decimal tokens preserved; no binary floating point conversion. */
final class Json {
    private final String text;
    private int pos;

    private Json(String text) { this.text = text; }

    static Object parse(String text) {
        var parser = new Json(text);
        Object result = parser.value(0);
        parser.space();
        if (parser.pos != text.length()) throw parser.error("trailing content");
        return result;
    }

    static String write(Object value) {
        if (value == null) return "null";
        if (value instanceof String s) {
            var out = new StringBuilder("\"");
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                if (c == '"' || c == '\\') out.append('\\').append(c);
                else if (c < 32) out.append(String.format(java.util.Locale.ROOT, "\\u%04x", (int) c));
                else out.append(c);
            }
            return out.append('"').toString();
        }
        if (value instanceof BigDecimal n) return n.toPlainString();
        if (value instanceof Integer || value instanceof Long || value instanceof Boolean) return value.toString();
        if (value instanceof Map<?, ?> map) {
            var out = new java.util.StringJoiner(",", "{", "}");
            for (var entry : map.entrySet()) {
                if (!(entry.getKey() instanceof String)) throw new IllegalArgumentException("JSON keys must be strings");
                out.add(write(entry.getKey()) + ":" + write(entry.getValue()));
            }
            return out.toString();
        }
        if (value instanceof Iterable<?> items) {
            var out = new java.util.StringJoiner(",", "[", "]");
            for (var item : items) out.add(write(item));
            return out.toString();
        }
        throw new IllegalArgumentException("Unsupported JSON value: " + value.getClass().getName());
    }

    private IllegalArgumentException error(String message) {
        return new IllegalArgumentException(message + " at column " + (pos + 1));
    }

    private void space() {
        while (pos < text.length() && " \t\r\n".indexOf(text.charAt(pos)) >= 0) pos++;
    }

    private boolean take(char c) {
        if (pos < text.length() && text.charAt(pos) == c) { pos++; return true; }
        return false;
    }

    private void need(char c) {
        space();
        if (!take(c)) throw error("expected '" + c + "'");
    }

    private Object value(int depth) {
        if (depth > 128) throw error("nesting exceeds 128");
        space();
        if (pos == text.length()) throw error("expected value");
        char c = text.charAt(pos);
        if (c == '"') return string();
        if (take('{')) {
            Map<String, Object> object = new LinkedHashMap<>();
            space();
            if (take('}')) return object;
            do {
                space();
                String key = string();
                need(':');
                if (object.containsKey(key)) throw error("duplicate key '" + key + "'");
                object.put(key, value(depth + 1));
                space();
                if (take('}')) return object;
                need(',');
            } while (true);
        }
        if (take('[')) {
            List<Object> array = new ArrayList<>();
            space();
            if (take(']')) return array;
            do {
                array.add(value(depth + 1));
                space();
                if (take(']')) return array;
                need(',');
            } while (true);
        }
        for (String literal : List.of("true", "false", "null")) {
            if (text.startsWith(literal, pos)) {
                pos += literal.length();
                return switch (literal) { case "true" -> true; case "false" -> false; default -> null; };
            }
        }
        int start = pos;
        take('-');
        if (!take('0')) digits();
        if (take('.')) digits();
        if (take('e') || take('E')) { if (!take('+')) take('-'); digits(); }
        String token = text.substring(start, pos);
        if (token.length() > 256) throw error("number exceeds 256 characters");
        try {
            var number = new BigDecimal(token);
            if (Math.abs((long) number.scale()) > 1000) throw error("decimal scale exceeds 1000");
            return number;
        } catch (NumberFormatException e) { throw error("invalid number"); }
    }

    private void digits() {
        int start = pos;
        while (pos < text.length() && text.charAt(pos) >= '0' && text.charAt(pos) <= '9') pos++;
        if (start == pos) throw error("expected digit");
    }

    private String string() {
        if (!take('"')) throw error("expected string");
        var result = new StringBuilder();
        while (pos < text.length()) {
            char c = text.charAt(pos++);
            if (c == '"') {
                String value = result.toString();
                for (int i = 0; i < value.length(); i++) {
                    char ch = value.charAt(i);
                    if (Character.isHighSurrogate(ch)) {
                        if (++i == value.length() || !Character.isLowSurrogate(value.charAt(i)))
                            throw error("unpaired Unicode surrogate");
                    } else if (Character.isLowSurrogate(ch)) throw error("unpaired Unicode surrogate");
                }
                return value;
            }
            if (c < 32) throw error("unescaped control character");
            if (c == '\\') {
                if (pos == text.length()) throw error("unfinished escape");
                char escape = text.charAt(pos++);
                c = switch (escape) {
                    case '"', '\\', '/' -> escape;
                    case 'b' -> '\b'; case 'f' -> '\f'; case 'n' -> '\n';
                    case 'r' -> '\r'; case 't' -> '\t';
                    case 'u' -> unicode();
                    default -> throw error("invalid escape");
                };
            }
            result.append(c);
        }
        throw error("unterminated string");
    }

    private char unicode() {
        if (pos + 4 > text.length()) throw error("unfinished Unicode escape");
        int value = 0;
        for (int i = 0; i < 4; i++) {
            char c = text.charAt(pos++);
            int digit = "0123456789abcdef".indexOf(Character.toLowerCase(c));
            if (digit < 0) throw error("invalid Unicode escape");
            value = value * 16 + digit;
        }
        return (char) value;
    }
}
