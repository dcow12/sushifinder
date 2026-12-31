package sushifinder.audit;

import java.math.BigDecimal;
import java.util.Map;

public final class JsonTest {
    public static void main(String[] args) {
        var object = (Map<?, ?>) Json.parse("{\"price\":0.10,\"name\":\"caf\\u00e9 \\ud83c\\udf63\",\"empty\":null}");
        Checks.equal(new BigDecimal("0.10"), object.get("price"));
        Checks.equal("café 🍣", object.get("name"));
        Checks.equal(new BigDecimal("1e-3"), Json.parse("1e-3"));
        for (String bad : new String[]{"", "01", "+1", "1.", "1e", "NaN", "[1,]", "{\"a\":null,\"a\":1}",
                "true false", "\"\\x\"", "\"\\ud800\"", "\"\n\"", "1e999999", "[".repeat(130)})
            Checks.rejects(() -> Json.parse(bad));
        System.out.println("JsonTest passed");
    }
}
