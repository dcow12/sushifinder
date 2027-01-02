package sushifinder.audit;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Prices are per serving. A missing count never implies a single piece. */
final class Pricing {
    enum State { known, unknown, invalid }
    record Amount(State state, BigDecimal value) { }
    record Result(Amount price, Amount pieces, BigDecimal perPiece, String reason) { }

    static Amount price(Object value) {
        if (value == null) return new Amount(State.unknown, null);
        if (!(value instanceof BigDecimal number) || number.signum() <= 0)
            return new Amount(State.invalid, null);
        return new Amount(State.known, number);
    }

    static Amount pieces(Object value) {
        Amount amount = price(value);
        if (amount.state() != State.known) return amount;
        try {
            amount.value().intValueExact();
            return amount;
        } catch (ArithmeticException e) { return new Amount(State.invalid, null); }
    }

    static Result calculate(Object priceValue, Object piecesValue) {
        Amount price = price(priceValue), pieces = pieces(piecesValue);
        String reason = null;
        if (price.state() == State.invalid) reason = "invalid_price";
        else if (pieces.state() == State.invalid) reason = "invalid_pieces";
        else if (price.state() == State.unknown && pieces.state() == State.unknown) reason = "unknown_price_and_pieces";
        else if (price.state() == State.unknown) reason = "unknown_price";
        else if (pieces.state() == State.unknown) reason = "unknown_pieces";
        BigDecimal unit = reason == null
                ? price.value().divide(pieces.value(), 6, RoundingMode.HALF_UP) : null;
        return new Result(price, pieces, unit, reason);
    }
}
