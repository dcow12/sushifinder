package sushifinder.audit;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Map;

public final class AuditCliTest {
    public static void main(String[] args) throws Exception {
        var folder = Files.createTempDirectory("sushi-cli-test");
        try (var output = new ByteArrayOutputStream(); var errors = new ByteArrayOutputStream();
             var out = new PrintStream(output, true, StandardCharsets.UTF_8);
             var err = new PrintStream(errors, true, StandardCharsets.UTF_8)) {
            Files.writeString(folder.resolve("menus.jsonl"), "{\"place\":\"branch\",\"status\":\"read\",\"lines\":[" + MenuAuditTest.line("") + "]}\n");
            Files.writeString(folder.resolve("prices.jsonl"), "");
            Checks.equal(0, AuditCli.run(new String[]{"--format", "json"}, out, err, folder));
            var data = (Map<?, ?>) Json.parse(output.toString(StandardCharsets.UTF_8));
            Checks.equal(true, data.containsKey("counts"));
            Checks.equal(1, AuditCli.run(new String[]{"--strict", "--max-diagnostics", "0"}, out, err, folder));
            for (String[] bad : new String[][]{{"--folder"}, {"--format", "csv"}, {"--details"}, {"--wat"},
                    {"--max-diagnostics", "-1"}, {"--max-diagnostics", "999999999999"}})
                Checks.equal(2, AuditCli.run(bad, out, err, folder));
            Checks.equal(0, AuditCli.run(new String[]{"--help"}, out, err, folder));
            Files.writeString(folder.resolve("menus.jsonl"), "{broken}\n");
            Checks.equal(1, AuditCli.run(new String[]{}, out, err, folder));
            Files.delete(folder.resolve("prices.jsonl"));
            Checks.equal(2, AuditCli.run(new String[]{}, out, err, folder));
        } finally {
            Files.deleteIfExists(folder.resolve("menus.jsonl"));
            Files.deleteIfExists(folder.resolve("prices.jsonl"));
            Files.delete(folder);
        }
        System.out.println("AuditCliTest passed");
    }
}
