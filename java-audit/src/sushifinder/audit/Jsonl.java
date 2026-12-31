package sushifinder.audit;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

final class Jsonl {
    record Row(Map<String, Object> value, Diagnostic.Context context) { }

    static List<Row> read(Path file, List<Diagnostic> diagnostics) throws IOException {
        var rows = new ArrayList<Row>();
        try (var reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            String text;
            int line = 0;
            while ((text = reader.readLine()) != null) {
                var context = new Diagnostic.Context(diagnostics, file.getFileName().toString(), ++line, "", null, null);
                try {
                    var object = Fields.object(Json.parse(text), context);
                    if (object != null) rows.add(new Row(object, context));
                } catch (IllegalArgumentException e) {
                    context.error("invalid_json", e.getMessage(), "Repair this JSONL record; one JSON object is required per line.");
                }
            }
        }
        return rows;
    }
}
