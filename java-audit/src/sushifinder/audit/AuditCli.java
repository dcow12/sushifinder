package sushifinder.audit;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.ArrayList;

public final class AuditCli {
    private static final String HELP = """
            Usage: sh java-audit/run [options]
              --folder PATH           Read PATH/menus.jsonl and PATH/prices.jsonl
              --format text|json      Default: text (first 50 diagnostics)
              --details               Include entries and original evidence in JSON
              --max-diagnostics N     Limit displayed diagnostics, not validation
              --strict                Fail on unknowns as well as integrity errors
              --help                  Show this help
            Exit: 0 consistent (unknowns allowed), 1 findings, 2 input/usage failure.
            JSON shows all diagnostics by default. Counts always cover the whole input.
            No network, database, input writes or automatic corrections.
            """;

    public static void main(String[] args) {
        Path folder = Path.of(System.getProperty("sushi.audit.defaultFolder", "data/real"));
        System.exit(run(args, System.out, System.err, folder));
    }

    static int run(String[] args, PrintStream out, PrintStream err, Path defaultFolder) {
        Path folder = defaultFolder;
        String format = "text";
        boolean details = false, strict = false;
        Integer limit = null;
        try {
            for (int i = 0; i < args.length; i++) {
                switch (args[i]) {
                    case "--help" -> { out.print(HELP); return 0; }
                    case "--strict" -> strict = true;
                    case "--details" -> details = true;
                    case "--folder" -> folder = Path.of(argument(args, ++i));
                    case "--format" -> format = argument(args, ++i);
                    case "--max-diagnostics" -> {
                        String value = argument(args, ++i);
                        if (!value.matches("[0-9]+")) throw new IllegalArgumentException("--max-diagnostics requires a nonnegative integer");
                        limit = Integer.valueOf(value);
                    }
                    default -> throw new IllegalArgumentException("Unknown option: " + args[i]);
                }
            }
            if (!(format.equals("text") || format.equals("json"))) throw new IllegalArgumentException("--format must be text or json");
            if (details && !format.equals("json")) throw new IllegalArgumentException("--details requires --format json");
            var diagnostics = new ArrayList<Diagnostic>();
            var menus = Jsonl.read(folder.resolve("menus.jsonl"), diagnostics);
            var prices = Jsonl.read(folder.resolve("prices.jsonl"), diagnostics);
            if (menus.isEmpty()) new Diagnostic.Context(diagnostics, "menus.jsonl", 1, "", null, null)
                    .error("empty_menus", "No usable menu records", "Check the selected input folder and JSONL records.");
            var lines = MenuAudit.audit(menus);
            var packages = PackageAudit.audit(menus, lines);
            var snapshots = SnapshotAudit.audit(prices, lines);
            var report = new Report(menus.size(), lines, packages, snapshots, diagnostics);
            int maximum = limit != null ? limit : format.equals("text") ? 50 : Integer.MAX_VALUE;
            if (format.equals("json")) out.println(Json.write(report.data(maximum, details)));
            else out.print(report.text(maximum));
            return report.errors() > 0 || (strict && report.unknowns() > 0) ? 1 : 0;
        } catch (InvalidPathException e) {
            err.println("Invalid folder path: " + e.getReason());
            return 2;
        } catch (IllegalArgumentException e) {
            err.println("Usage error: " + e.getMessage());
            return 2;
        } catch (IOException e) {
            err.println("Cannot read audit inputs in " + folder.toAbsolutePath() + ": " + e.getMessage());
            return 2;
        }
    }

    private static String argument(String[] args, int index) {
        if (index == args.length || args[index].startsWith("--")) throw new IllegalArgumentException("Missing option value");
        return args[index];
    }
}
