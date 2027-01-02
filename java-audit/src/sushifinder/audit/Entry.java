package sushifinder.audit;

import java.util.Map;

record Entry(String kind, Map<String, Object> source, Diagnostic.Context context, Pricing.Result pricing) { }
