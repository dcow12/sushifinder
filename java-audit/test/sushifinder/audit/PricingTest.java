package sushifinder.audit;

import java.math.BigDecimal;

public final class PricingTest {
    private static Object number(String value) { return Json.parse(value); }
    public static void main(String[] args) {
        Checks.equal(new BigDecimal("0.100000"), Pricing.calculate(number("0.30"), number("3")).perPiece());
        Checks.equal(new BigDecimal("0.333333"), Pricing.calculate(number("1"), number("3")).perPiece());
        Checks.equal(new BigDecimal("0.166667"), Pricing.calculate(number("1"), number("6")).perPiece());
        Checks.equal(new BigDecimal("4.995000"), Pricing.calculate(number("9.99"), number("2.0")).perPiece());
        Checks.equal("unknown_pieces", Pricing.calculate(number("5"), null).reason());
        Checks.equal("unknown_price", Pricing.calculate(null, number("2")).reason());
        Checks.equal("unknown_price_and_pieces", Pricing.calculate(null, null).reason());
        for (Object invalid : new Object[]{number("0"), number("-2"), "3", true}) {
            Checks.equal(Pricing.State.invalid, Pricing.price(invalid).state());
            Checks.equal(null, Pricing.calculate(invalid, number("2")).perPiece());
        }
        for (Object invalid : new Object[]{number("1.5"), number("2147483648"), "2", false})
            Checks.equal("invalid_pieces", Pricing.calculate(number("5"), invalid).reason());
        Checks.equal(new BigDecimal("100000000000000000.010000"),
                Pricing.calculate(number("100000000000000000.01"), number("1")).perPiece());
        System.out.println("PricingTest passed");
    }
}
