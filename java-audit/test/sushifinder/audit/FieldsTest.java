package sushifinder.audit;

import java.util.ArrayList;
import java.util.Map;

public final class FieldsTest {
    public static void main(String[] args) {
        var diagnostics = new ArrayList<Diagnostic>();
        var context = new Diagnostic.Context(diagnostics, "menus.jsonl", 7, "/lines/2", "branch", "item");
        Fields.evidence(Map.of("url", "file:///tmp/menu", "menuText", "Tuna", "readOn", "2026-02-30",
                "firstSeen", "2026-03-01"), context);
        Checks.equal("invalid_url", diagnostics.getFirst().code());
        Checks.equal("/lines/2/url", diagnostics.getFirst().path());
        Checks.equal(7, diagnostics.getFirst().line());
        Checks.equal("invalid_date", diagnostics.getLast().code());
        Fields.pricing(Map.of(), context);
        Checks.equal("unknown", diagnostics.getLast().severity());
        Checks.equal("unknown_pieces", diagnostics.getLast().code());
        diagnostics.clear();
        Fields.evidence(Map.of("url", "https://example.test/menu", "menuText", "Tuna", "readOn", "2026-03-01",
                "firstSeen", "2026-03-02"), context);
        Checks.equal("date_order", diagnostics.getFirst().code());
        System.out.println("FieldsTest passed");
    }
}
