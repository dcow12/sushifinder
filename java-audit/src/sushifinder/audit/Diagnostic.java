package sushifinder.audit;

import java.util.List;

record Diagnostic(String severity, String code, String file, int line, String path,
                  String place, String item, String message, String action) {
    record Context(List<Diagnostic> diagnostics, String file, int line, String path, String place, String item) {
        Context at(String field) { return new Context(diagnostics, file, line, path + "/" + field, place, item); }
        Context identity(String restaurant, String entry) {
            return new Context(diagnostics, file, line, path, restaurant, entry);
        }
        void error(String code, String message, String action) { add("error", code, message, action); }
        void unknown(String code, String message, String action) { add("unknown", code, message, action); }
        private void add(String severity, String code, String message, String action) {
            diagnostics.add(new Diagnostic(severity, code, file, line, path, place, item, message, action));
        }
    }
}
