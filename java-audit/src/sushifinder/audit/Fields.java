package sushifinder.audit;

import java.net.URI;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;

final class Fields {
    private Fields() { }

    static Map<String, Object> object(Object value, Diagnostic.Context context) {
        if (value instanceof Map<?, ?> map) {
            // Json only creates maps with string keys. Copy without unchecked casts.
            var result = new java.util.LinkedHashMap<String, Object>();
            map.forEach((k, v) -> result.put((String) k, v));
            return result;
        }
        context.error("invalid_object", "Expected a JSON object", "Restore an object in this field.");
        return null;
    }

    static List<?> array(Object value, Diagnostic.Context context) {
        if (value instanceof List<?> list) return list;
        context.error("invalid_array", "Expected a JSON array", "Use an array; an empty array means no entries.");
        return List.of();
    }

    static String text(Map<String, Object> object, String key, Diagnostic.Context context) {
        Object value = object.get(key);
        if (value instanceof String s && !s.isBlank()) return s;
        context.at(key).error("missing_text", "Expected nonblank text", "Restore " + key + " from the source record.");
        return null;
    }

    static String date(Map<String, Object> object, String key, Diagnostic.Context context) {
        String value = text(object, key, context);
        if (value == null) return null;
        try {
            if (!value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw new DateTimeParseException("ISO date", value, 0);
            LocalDate.parse(value);
            return value;
        } catch (DateTimeParseException e) {
            context.at(key).error("invalid_date", "Expected a real YYYY-MM-DD date", "Check the source observation date.");
            return null;
        }
    }

    static void evidence(Map<String, Object> object, Diagnostic.Context context) {
        text(object, "menuText", context);
        String url = text(object, "url", context);
        if (url != null) {
            try {
                URI uri = URI.create(url);
                if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) || uri.getHost() == null)
                    throw new IllegalArgumentException();
            } catch (IllegalArgumentException e) {
                context.at("url").error("invalid_url", "Expected an absolute HTTP(S) menu URL", "Restore the branch's source URL.");
            }
        }
        String read = date(object, "readOn", context), first = date(object, "firstSeen", context);
        if (read != null && first != null && first.compareTo(read) > 0)
            context.at("firstSeen").error("date_order", "First seen is after last read", "Check both dates against source metadata.");
    }

    static Pricing.Result pricing(Map<String, Object> object, Diagnostic.Context context) {
        var result = Pricing.calculate(object.get("price"), object.get("pieces"));
        for (String key : List.of("price", "pieces")) {
            var amount = key.equals("price") ? result.price() : result.pieces();
            if (amount.state() == Pricing.State.invalid)
                context.at(key).error("invalid_" + key, "Invalid " + key,
                        key.equals("price") ? "Use a positive JSON number or null for unknown."
                                : "Use a positive integer up to 2147483647, or null for unknown.");
            else if (amount.state() == Pricing.State.unknown)
                context.at(key).unknown("unknown_" + key, "No explicit " + key,
                        "Check this exact menu serving; leave unknown until supported by evidence.");
        }
        return result;
    }
}
