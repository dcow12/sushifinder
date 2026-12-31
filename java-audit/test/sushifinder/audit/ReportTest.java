package sushifinder.audit;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class ReportTest {
    public static void main(String[] args) {
        var diagnostics = new ArrayList<Diagnostic>();
        var context = new Diagnostic.Context(diagnostics, "menus.jsonl", 1, "/lines/0", "branch", "a");
        var source = Fields.object(Json.parse(MenuAuditTest.line(",\"price\":6,\"pieces\":6").replace("nigiri", "roll")), context);
        var entry = new Entry("line", source, context, Pricing.calculate(source.get("price"), source.get("pieces")));
        context.unknown("unknown_test", "Unknown", "Check source.");
        context.error("invalid_test", "Invalid", "Repair source.");
        var report = new Report(1, List.of(entry), List.of(), new SnapshotAudit.Result(List.of(), 0, 0), diagnostics);
        var data = report.data(1, true);
        var decoded = (Map<?, ?>) Json.parse(Json.write(data));
        Checks.equal(true, decoded.containsKey("entries"));
        var rendered = (Map<?, ?>) ((List<?>) data.get("entries")).getFirst();
        Checks.equal(null, rendered.get("fishPerPiece"));
        Checks.equal("1.000000", rendered.get("perListedPiece").toString());
        Checks.equal(1, data.get("diagnosticsOmitted"));
        Checks.equal(true, report.text(1).contains("error invalid_test"));
        Checks.equal("tab\tquote\"line\n", Json.parse(Json.write("tab\tquote\"line\n")));
        System.out.println("ReportTest passed");
    }
}
