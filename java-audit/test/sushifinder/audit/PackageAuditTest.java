package sushifinder.audit;

import java.util.ArrayList;
import java.util.List;

public final class PackageAuditTest {
    public static void main(String[] args) {
        var diagnostics = new ArrayList<Diagnostic>();
        var context = new Diagnostic.Context(diagnostics, "menus.jsonl", 1, "", "branch", null);
        String pack = MenuAuditTest.line(",\"price\":40,\"includes\":[\"salmon\",\"tuna\"],\"allowances\":{"
                + "\"salmon\":{\"state\":\"capped\",\"limit\":0,\"excerpt\":\"2 per round\"}}")
                .replace("\"id\":\"a\"", "\"id\":\"package-a\"");
        var menu = Fields.object(Json.parse("{\"place\":\"branch\",\"packages\":[" + pack + "]}"), context);
        var entries = PackageAudit.audit(List.of(new Jsonl.Row(menu, context)), List.of());
        Checks.equal(1, entries.size());
        Checks.equal(null, entries.getFirst().pricing().perPiece());
        Checks.equal("package_not_per_piece", entries.getFirst().pricing().reason());
        Checks.equal(true, diagnostics.stream().anyMatch(d -> d.code().equals("unknown_allowance") && d.path().endsWith("/tuna")));
        Checks.equal(true, diagnostics.stream().anyMatch(d -> d.code().equals("invalid_cap")));
        System.out.println("PackageAuditTest passed");
    }
}
