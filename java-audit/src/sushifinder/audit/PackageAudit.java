package sushifinder.audit;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Package membership and time limits never establish unlimited fish. */
final class PackageAudit {
    static List<Entry> audit(List<Jsonl.Row> rows, List<Entry> lines) {
        var entries = new ArrayList<Entry>();
        var ids = new HashSet<String>();
        for (var line : lines) if (line.context().item() != null) ids.add(line.context().item());
        for (var row : rows) {
            String place = row.value().get("place") instanceof String s ? s : null;
            var context = row.context().identity(place, null);
            // MenuAudit has already reported malformed collections.
            if (!(row.value().get("packages") instanceof List<?> packages)) continue;
            for (int i = 0; i < packages.size(); i++) {
                var at = context.at("packages").at(Integer.toString(i));
                var pack = Fields.object(packages.get(i), at);
                if (pack == null) continue;
                String id = Fields.text(pack, "id", at);
                at = at.identity(place, id);
                MenuAudit.unique(ids, id, at.at("id"), "duplicate_entry");
                MenuAudit.identity(pack, place, at);
                Fields.text(pack, "name", at);
                Fields.evidence(pack, at);
                MenuAudit.certainty(pack, at);
                var price = Pricing.price(pack.get("price"));
                if (price.state() == Pricing.State.invalid)
                    at.at("price").error("invalid_price", "Invalid package price", "Use a positive JSON number for the full package price.");
                else if (price.state() == Pricing.State.unknown)
                    at.at("price").unknown("unknown_price", "Package price is unknown", "Locate the price for this exact tier and service window.");
                if (pack.get("timeLimitMinutes") != null && Pricing.pieces(pack.get("timeLimitMinutes")).state() != Pricing.State.known)
                    at.at("timeLimitMinutes").error("invalid_time_limit", "Expected positive whole minutes", "Check the package's printed time limit.");
                var includes = cuts(pack, "includes", at);
                var excludes = cuts(pack, "excludes", at);
                if (includes.isEmpty())
                    at.at("includes").unknown("unknown_coverage", "No named included cuts", "Find the tier's named inclusions; do not infer them from AYCE wording.");
                if (includes.stream().anyMatch(excludes::contains))
                    at.error("coverage_conflict", "A cut is both included and excluded", "Resolve the tier's membership against its source text.");
                Map<String, Object> allowances = pack.containsKey("allowances")
                        ? Fields.object(pack.get("allowances"), at.at("allowances")) : Map.of();
                if (allowances != null) {
                    for (String cut : includes) {
                        if (!allowances.containsKey(cut))
                            at.at("allowances").at(pointer(cut)).unknown("unknown_allowance", "No per-person allowance for " + cut,
                                    "Confirm unlimited service or an explicit whole-meal cap per person.");
                    }
                    for (var allowance : allowances.entrySet()) {
                        var ref = at.at("allowances").at(pointer(allowance.getKey()));
                        if (!includes.contains(allowance.getKey()))
                            ref.error("allowance_not_included", "Allowance has no named inclusion", "Resolve the allowance's tier and included cut.");
                        checkAllowance(allowance.getValue(), ref);
                    }
                }
                entries.add(new Entry("package", pack, at, new Pricing.Result(price,
                        new Pricing.Amount(Pricing.State.unknown, null), null, "package_not_per_piece")));
            }
        }
        return entries;
    }

    private static Set<String> cuts(Map<String, Object> pack, String key, Diagnostic.Context context) {
        var result = new HashSet<String>();
        var values = MenuAudit.collection(pack, key, context);
        for (int i = 0; i < values.size(); i++) {
            Object value = values.get(i);
            var at = context.at(key).at(Integer.toString(i));
            if (!(value instanceof String cut) || cut.isBlank())
                at.error("invalid_cut", "Expected a named cut", "Restore the cut identifier from the source record.");
            else MenuAudit.unique(result, cut, at, "duplicate_cut");
        }
        // Stable iteration for reproducible diagnostics.
        return new java.util.TreeSet<>(result);
    }

    private static void checkAllowance(Object value, Diagnostic.Context context) {
        var allowance = Fields.object(value, context);
        if (allowance == null) return;
        String state = Fields.text(allowance, "state", context);
        Fields.text(allowance, "excerpt", context);
        if (!("capped".equals(state) || "unlimited".equals(state)))
            context.at("state").error("invalid_allowance", "Expected capped or unlimited", "Use only the allowance supported by the excerpt.");
        else if ("capped".equals(state) && Pricing.pieces(allowance.get("limit")).state() != Pricing.State.known)
            context.at("limit").error("invalid_cap", "A cap requires a positive whole-meal total per person", "Do not substitute order sizes, round limits or time limits.");
        else if ("unlimited".equals(state) && allowance.get("limit") != null)
            context.at("limit").error("unlimited_with_cap", "Unlimited allowance also has a cap", "Resolve the contradictory allowance evidence.");
    }

    private static String pointer(String key) { return key.replace("~", "~0").replace("/", "~1"); }
}
