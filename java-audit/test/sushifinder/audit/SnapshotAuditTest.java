package sushifinder.audit;

import java.util.ArrayList;
import java.util.List;

public final class SnapshotAuditTest {
    public static void main(String[] args) {
        var diagnostics = new ArrayList<Diagnostic>();
        var context = new Diagnostic.Context(diagnostics, "menus.jsonl", 1, "/lines/0", "branch", "a");
        var source = Fields.object(Json.parse(MenuAuditTest.line(",\"price\":6.0,\"pieces\":2")), context);
        var line = new Entry("line", source, context, Pricing.calculate(source.get("price"), source.get("pieces")));
        var rows = new ArrayList<Jsonl.Row>();
        for (String value : List.of("{\"place\":\"branch\",\"line\":\"a\",\"seenOn\":\"2026-12-21\",\"price\":6,\"pieces\":2.0}",
                "{\"place\":\"branch\",\"line\":\"a\",\"seenOn\":\"2026-12-20\",\"price\":5}",
                "{\"place\":\"branch\",\"line\":\"a\",\"seenOn\":\"2026-12-21\",\"price\":7,\"pieces\":2}")) {
            var at = new Diagnostic.Context(diagnostics, "prices.jsonl", rows.size() + 1, "", null, null);
            rows.add(new Jsonl.Row(Fields.object(Json.parse(value), at), at));
        }
        var result = SnapshotAudit.audit(rows, List.of(line));
        Checks.equal(2, result.sameDayMatches());
        Checks.equal(1, result.historicalOrUnmatched());
        Checks.equal(1L, diagnostics.stream().filter(d -> d.code().equals("snapshot_mismatch")).count());
        Checks.equal(1L, diagnostics.stream().filter(d -> d.code().equals("duplicate_observation")).count());
        Checks.equal(false, diagnostics.stream().anyMatch(d -> d.code().equals("missing_snapshot")));
        System.out.println("SnapshotAuditTest passed");
    }
}
