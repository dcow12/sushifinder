package sushifinder.audit;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/** All restaurants and prices in this fixture are invented, isolated from data/real. */
public final class AuditRegressionTest {
    private record Run(int status, String output, String error) { }

    private static Run run(Path folder, String... args) {
        var output = new ByteArrayOutputStream();
        var error = new ByteArrayOutputStream();
        try (var out = new PrintStream(output, true, StandardCharsets.UTF_8);
             var err = new PrintStream(error, true, StandardCharsets.UTF_8)) {
            int status = AuditCli.run(args, out, err, folder);
            return new Run(status, output.toString(StandardCharsets.UTF_8), error.toString(StandardCharsets.UTF_8));
        }
    }

    private static String serving(String id, String style, String extra) {
        return MenuAuditTest.line(extra).replace("\"id\":\"a\"", "\"id\":\"" + id + "\"")
                .replace("\"style\":\"nigiri\"", "\"style\":\"" + style + "\"");
    }

    private static byte[] digest(Path path) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(path));
    }

    public static void main(String[] args) throws Exception {
        Path folder = Files.createTempDirectory("sushi regression ");
        Path menus = folder.resolve("menus.jsonl"), prices = folder.resolve("prices.jsonl");
        try {
            String pack = serving("p", "nigiri", ",\"price\":40,\"includes\":[\"salmon\"],"
                    + "\"allowances\":{\"salmon\":{\"state\":\"unlimited\",\"excerpt\":\"Unlimited salmon\"}}");
            Files.writeString(menus, "{\"place\":\"branch\",\"status\":\"read\",\"lines\":["
                    + serving("a", "nigiri", ",\"price\":0.30,\"pieces\":3") + ","
                    + serving("b", "roll", ",\"price\":12,\"pieces\":6") + ","
                    + serving("c", "handroll", ",\"price\":5") + "],\"packages\":[" + pack + "]}\r\n"
                    + "{\"place\":\"unread-branch\",\"status\":\"blocked\"}");
            Files.writeString(prices, "{\"place\":\"branch\",\"line\":\"a\",\"seenOn\":\"2026-12-21\",\"price\":0.3,\"pieces\":3}\n"
                    + "{\"place\":\"branch\",\"line\":\"b\",\"seenOn\":\"2026-12-21\",\"price\":12,\"pieces\":6}\n"
                    + "{\"place\":\"branch\",\"line\":\"c\",\"seenOn\":\"2026-12-21\",\"price\":5}");
            byte[] beforeMenu = digest(menus), beforePrice = digest(prices);
            Run first = run(folder, "--format", "json", "--details");
            Checks.equal(0, first.status());
            Checks.equal("", first.error());
            Checks.equal(first.output(), run(folder, "--format", "json", "--details").output());
            Checks.equal(true, Arrays.equals(beforeMenu, digest(menus)) && Arrays.equals(beforePrice, digest(prices)));
            var report = (Map<?, ?>) Json.parse(first.output());
            var counts = (Map<?, ?>) report.get("counts");
            Checks.equal(new BigDecimal("0"), counts.get("errors"));
            Checks.equal(new BigDecimal("1"), counts.get("fishComparableLines"));
            var entries = (List<?>) report.get("entries");
            var nigiri = (Map<?, ?>) entries.get(0);
            Checks.equal(new BigDecimal("0.100000"), nigiri.get("fishPerPiece"));
            Checks.equal("machine", nigiri.get("certainty"));
            Checks.equal(null, ((Map<?, ?>) entries.get(1)).get("fishPerPiece"));
            Checks.equal("unknown_pieces", ((Map<?, ?>) entries.get(2)).get("reason"));
            Checks.equal("not_applicable", ((Map<?, ?>) entries.get(3)).get("piecesState"));
            Checks.equal(null, ((Map<?, ?>) entries.get(3)).get("perListedPiece"));
            Checks.equal(1, run(folder, "--strict", "--max-diagnostics", "0").status());

            // Corrupt a same-day count. Hiding diagnostics must not hide failure.
            Files.writeString(prices, Files.readString(prices).replace("\"pieces\":3", "\"pieces\":2"));
            Run mismatch = run(folder, "--format", "json", "--max-diagnostics", "0");
            Checks.equal(1, mismatch.status());
            Checks.equal(true, mismatch.output().contains("\"snapshot_mismatch\":1"));

            // Duplicate keys are rejected, and later records still get audited.
            Files.writeString(menus, "{\"place\":null,\"place\":\"branch\"}\n"
                    + "{\"place\":\"other\",\"status\":\"read\",\"lines\":["
                    + serving("bad", "nigiri", ",\"price\":-1,\"pieces\":1.5") + "]}");
            Run malformed = run(folder, "--format", "json");
            Checks.equal(1, malformed.status());
            for (String code : List.of("invalid_json", "invalid_price", "invalid_pieces", "wrong_place"))
                Checks.equal(true, malformed.output().contains("\"" + code + "\""));

            // Invalid UTF-8 is an input failure, never a replacement-character success.
            Files.write(menus, new byte[]{(byte) 0xc3, 0x28});
            Run encoding = run(folder, "--format", "json");
            Checks.equal(2, encoding.status());
            Checks.equal("", encoding.output());
            Checks.equal(true, encoding.error().contains("Cannot read audit inputs"));
        } finally {
            Files.deleteIfExists(menus); Files.deleteIfExists(prices); Files.delete(folder);
        }
        System.out.println("AuditRegressionTest passed");
    }
}
