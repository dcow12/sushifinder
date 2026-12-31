package sushifinder.audit;

import java.nio.file.Files;
import java.util.ArrayList;

public final class MenuAuditTest {
    static String line(String extra) {
        return "{\"id\":\"a\",\"place\":\"branch\",\"name\":\"Tuna\",\"style\":\"nigiri\","
                + "\"url\":\"https://example.test/menu\",\"menuText\":\"Tuna 2pcs 6\","
                + "\"readOn\":\"2026-12-21\",\"firstSeen\":\"2026-12-20\"" + extra + "}";
    }
    public static void main(String[] args) throws Exception {
        var file = Files.createTempFile("sushi-menu-test", ".jsonl");
        try {
            Files.writeString(file, "{\"place\":\"branch\",\"status\":\"read\",\"lines\":["
                    + line(",\"price\":6,\"pieces\":2") + "," + line("") + "]}\n{broken}\n");
            var diagnostics = new ArrayList<Diagnostic>();
            var rows = Jsonl.read(file, diagnostics);
            var entries = MenuAudit.audit(rows);
            Checks.equal(2, entries.size());
            Checks.equal("invalid_json", diagnostics.getFirst().code());
            Checks.equal(2, diagnostics.getFirst().line());
            Checks.equal(true, diagnostics.stream().anyMatch(d -> d.code().equals("duplicate_line")));
            Checks.equal("unknown_price_and_pieces", entries.getLast().pricing().reason());
            Checks.equal("/lines/1", entries.getLast().context().path());
        } finally { Files.delete(file); }
        System.out.println("MenuAuditTest passed");
    }
}
