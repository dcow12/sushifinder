package sushifinder.audit;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class MenuAudit {
    static final Set<String> STATUSES = Set.of("read", "nothing", "scripts", "blocked", "unreachable",
            "elsewhere", "gone", "no-site", "unread");

    static List<Entry> audit(List<Jsonl.Row> rows) {
        var entries = new ArrayList<Entry>();
        var restaurants = new HashSet<String>();
        var ids = new HashSet<String>();
        for (var row : rows) {
            var menu = row.value();
            String place = Fields.text(menu, "place", row.context());
            var context = row.context().identity(place, null);
            unique(restaurants, place, context.at("place"), "duplicate_menu");
            String status = Fields.text(menu, "status", context);
            if (status != null && !STATUSES.contains(status))
                context.at("status").error("invalid_status", "Unknown menu status", "Use a status defined by PlaceMenu.");
            List<?> lines = collection(menu, "lines", context), packages = collection(menu, "packages", context);
            if ((!(lines.isEmpty() && packages.isEmpty())) != "read".equals(status))
                context.at("status").error("status_contents", "Menu contents disagree with status", "Check the read result and published entries.");
            if (menu.get("readOn") != null) Fields.date(menu, "readOn", context);
            for (int i = 0; i < lines.size(); i++) {
                var at = context.at("lines").at(Integer.toString(i));
                var line = Fields.object(lines.get(i), at);
                if (line == null) continue;
                String id = Fields.text(line, "id", at);
                at = at.identity(place, id);
                unique(ids, id, at.at("id"), "duplicate_line");
                identity(line, place, at);
                Fields.text(line, "name", at);
                String style = Fields.text(line, "style", at);
                if (style != null && !Set.of("nigiri", "sashimi", "roll", "handroll").contains(style))
                    at.at("style").error("invalid_style", "Unknown serving style", "Restore nigiri, sashimi, roll or handroll from the source.");
                Fields.evidence(line, at);
                certainty(line, at);
                entries.add(new Entry("line", line, at, Fields.pricing(line, at)));
            }
        }
        return entries;
    }

    static List<?> collection(Map<String, Object> object, String key, Diagnostic.Context context) {
        return object.containsKey(key) ? Fields.array(object.get(key), context.at(key)) : List.of();
    }

    static void identity(Map<String, Object> object, String place, Diagnostic.Context context) {
        String ownPlace = Fields.text(object, "place", context);
        if (ownPlace != null && !ownPlace.equals(place))
            context.at("place").error("wrong_place", "Entry belongs to another restaurant", "Resolve the branch identity before using this entry.");
    }

    static void certainty(Map<String, Object> object, Diagnostic.Context context) {
        Object value = object.getOrDefault("certainty", "machine");
        if (!(value instanceof String s) || !(s.equals("machine") || s.equals("confirmed")))
            context.at("certainty").error("invalid_certainty", "Expected machine or confirmed", "Keep machine output distinct from human decisions.");
    }

    static void unique(Set<String> seen, String value, Diagnostic.Context context, String code) {
        if (value != null && !seen.add(value))
            context.error(code, "Duplicate identifier: " + value, "Resolve the duplicate at its source; do not silently overwrite it.");
    }
}
