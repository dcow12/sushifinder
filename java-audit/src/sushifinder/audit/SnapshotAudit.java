package sushifinder.audit;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;

final class SnapshotAudit {
    record Key(String place, String item, String date) { }
    record Result(List<Entry> observations, int sameDayMatches, int historicalOrUnmatched) { }

    static Result audit(List<Jsonl.Row> rows, List<Entry> lines) {
        var current = new HashMap<Key, Entry>();
        for (var line : lines) {
            Object day = line.source().get("readOn");
            if (line.context().place() != null && line.context().item() != null && day instanceof String date)
                current.putIfAbsent(new Key(line.context().place(), line.context().item(), date), line);
        }
        var seen = new HashSet<Key>();
        var observations = new ArrayList<Entry>();
        int matches = 0, unmatched = 0;
        for (var row : rows) {
            var value = row.value();
            String place = Fields.text(value, "place", row.context());
            String item = Fields.text(value, "line", row.context());
            var context = row.context().identity(place, item);
            String date = Fields.date(value, "seenOn", context);
            var key = new Key(place, item, date);
            if (place != null && item != null && date != null && !seen.add(key))
                context.error("duplicate_observation", "Duplicate restaurant/item/day observation",
                        "Resolve both price observations; do not choose one silently.");
            var pricing = Fields.pricing(value, context);
            observations.add(new Entry("observation", value, context, pricing));
            Entry line = current.get(key);
            if (line == null) { unmatched++; continue; }
            matches++;
            if (!same(line.pricing().price(), pricing.price()) || !same(line.pricing().pieces(), pricing.pieces()))
                context.error("snapshot_mismatch", "Same-day price or piece count differs from "
                                + line.context().file() + ":" + line.context().line() + line.context().path(),
                        "Compare both records with their original source; keep historical days separate.");
        }
        for (var row : current.entrySet()) {
            if (row.getValue().pricing().price().state() == Pricing.State.known && !seen.contains(row.getKey()))
                row.getValue().context().unknown("missing_snapshot", "Priced menu entry has no same-day observation",
                        "Check the import's price-history output; do not invent a historical observation.");
        }
        return new Result(observations, matches, unmatched);
    }

    private static boolean same(Pricing.Amount left, Pricing.Amount right) {
        if (left.state() != right.state()) return false;
        return left.state() != Pricing.State.known || left.value().compareTo(right.value()) == 0;
    }
}
