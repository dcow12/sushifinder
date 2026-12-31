package sushifinder.audit;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

record Report(int menus, List<Entry> lines, List<Entry> packages, SnapshotAudit.Result snapshots,
              List<Diagnostic> diagnostics) {
    long errors() { return diagnostics.stream().filter(d -> d.severity().equals("error")).count(); }
    long unknowns() { return diagnostics.size() - errors(); }

    Map<String, Object> data(int limit, boolean details) {
        var result = new LinkedHashMap<String, Object>();
        result.put("schemaVersion", 1);
        result.put("scope", "Local menu pricing consistency; does not verify source facts, branch identity, freshness or coverage.");
        result.put("rounding", "Original decimal prices preserved; per-listed-piece division uses 6 decimals, HALF_UP.");
        var counts = new LinkedHashMap<String, Object>();
        counts.put("menuRecords", menus);
        counts.put("menuLines", lines.size());
        counts.put("packages", packages.size());
        counts.put("priceObservations", snapshots.observations().size());
        counts.put("sameDayComparisons", snapshots.sameDayMatches());
        counts.put("historicalOrUnmatchedObservations", snapshots.historicalOrUnmatched());
        counts.put("menuLinesWithKnownPrice", lines.stream().filter(e -> e.pricing().price().state() == Pricing.State.known).count());
        counts.put("menuLinesWithKnownPieces", lines.stream().filter(e -> e.pricing().pieces().state() == Pricing.State.known).count());
        counts.put("menuLinesWithListedPiecePrice", lines.stream().filter(e -> e.pricing().perPiece() != null).count());
        counts.put("fishComparableLines", lines.stream().filter(Report::fishComparable).count());
        counts.put("errors", errors());
        counts.put("unknowns", unknowns());
        result.put("counts", counts);
        var byCode = new TreeMap<String, Long>();
        diagnostics.forEach(d -> byCode.merge(d.code(), 1L, Long::sum));
        result.put("diagnosticCounts", byCode);
        var sorted = diagnostics.stream().sorted(Comparator.comparing(Diagnostic::severity)
                .thenComparing(Diagnostic::file).thenComparingInt(Diagnostic::line)
                .thenComparing(Diagnostic::path).thenComparing(Diagnostic::code)).toList();
        result.put("diagnosticsOmitted", Math.max(0, sorted.size() - limit));
        result.put("diagnostics", sorted.stream().limit(limit).map(Report::diagnostic).toList());
        if (details) {
            var entries = new ArrayList<Map<String, Object>>();
            lines.forEach(e -> entries.add(entry(e)));
            packages.forEach(e -> entries.add(entry(e)));
            snapshots.observations().forEach(e -> entries.add(entry(e)));
            result.put("entries", entries);
        }
        return result;
    }

    private static boolean fishComparable(Entry e) {
        Object style = e.source().get("style");
        return e.kind().equals("line") && ("nigiri".equals(style) || "sashimi".equals(style)) && e.pricing().perPiece() != null;
    }

    private static Map<String, Object> entry(Entry e) {
        var out = new LinkedHashMap<String, Object>();
        out.put("kind", e.kind());
        out.put("file", e.context().file());
        out.put("line", e.context().line());
        out.put("path", e.context().path());
        out.put("place", e.context().place());
        out.put("item", e.context().item());
        for (String key : List.of("name", "style", "url", "menuText", "readOn", "seenOn"))
            out.put(key, e.source().get(key));
        out.put("certainty", e.kind().equals("observation") ? null : e.source().getOrDefault("certainty", "machine"));
        out.put("priceState", e.pricing().price().state().name());
        out.put("price", e.pricing().price().value());
        out.put("piecesState", e.kind().equals("package") ? "not_applicable" : e.pricing().pieces().state().name());
        out.put("pieces", e.pricing().pieces().value());
        out.put("perListedPiece", e.pricing().perPiece());
        out.put("fishPerPiece", fishComparable(e) ? e.pricing().perPiece() : null);
        out.put("reason", e.pricing().reason());
        if (e.kind().equals("package")) {
            for (String key : List.of("meal", "includes", "excludes", "allowances", "timeLimitMinutes", "weekdaysOnly", "sashimiExtra"))
                out.put(key, e.source().get(key));
        }
        return out;
    }

    private static Map<String, Object> diagnostic(Diagnostic d) {
        var out = new LinkedHashMap<String, Object>();
        out.put("severity", d.severity()); out.put("code", d.code());
        out.put("file", d.file()); out.put("line", d.line()); out.put("path", d.path());
        out.put("place", d.place()); out.put("item", d.item());
        out.put("message", d.message()); out.put("action", d.action());
        return out;
    }

    String text(int limit) {
        var data = data(limit, false);
        var out = new StringBuilder("SushiFinder Java menu audit (local consistency only)\n");
        out.append("Counts: ").append(Json.write(data.get("counts"))).append('\n');
        out.append("Diagnostics: ").append(Json.write(data.get("diagnosticCounts"))).append('\n');
        diagnostics.stream().sorted(Comparator.comparing(Diagnostic::severity).thenComparing(Diagnostic::file)
                .thenComparingInt(Diagnostic::line).thenComparing(Diagnostic::path).thenComparing(Diagnostic::code))
                .limit(limit).forEach(d -> out.append(d.severity()).append(' ').append(d.code()).append(' ')
                        .append(d.file()).append(':').append(d.line()).append(d.path()).append(" [")
                        .append(d.place()).append('/').append(d.item()).append("]: ")
                        .append(d.message()).append(". Next: ").append(d.action()).append('\n'));
        out.append("Diagnostics omitted: ").append(data.get("diagnosticsOmitted")).append('\n');
        return out.toString();
    }
}
