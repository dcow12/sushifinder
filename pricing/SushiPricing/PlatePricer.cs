namespace SushiPricing;

/// <summary>
/// Works out what one plate costs at each restaurant, going by its own menu.
/// The same rules are in api/sushifinder/real/order.py, and data/pricing-cases.json tests both.
/// </summary>
public static class PlatePricer
{
    // What a menu's plain word also answers. "Tuna" is not a promise of lean bluefin,
    // so these only go from the plain word to the exact cut, and never the other way.
    private static readonly Dictionary<string, string[]> AlsoAnswers = new()
    {
        ["maguro"] = ["akami", "yellowfin"],
        ["toro-any"] = ["otoro", "chutoro"],
        ["uni"] = ["hokkaido-uni"],
        ["bluefin-any"] = ["akami"],
    };

    /// <summary>
    /// The most answered plate first, then the cheapest, then the nearest.
    /// Restaurants that list none of it are left out.
    /// </summary>
    public static List<Quote> PriceEverywhere(PriceRequest request) =>
        request.Restaurants
            .Select(restaurant => (restaurant.Miles, Quote: PriceAt(restaurant, request.Plate)))
            .Where(priced => Count(priced.Quote, ItemState.Missing) < request.Plate.Count)
            .OrderByDescending(priced => Count(priced.Quote, ItemState.Priced))
            .ThenBy(priced => Count(priced.Quote, ItemState.Missing))
            .ThenBy(priced => Count(priced.Quote, ItemState.NoPrice))
            // C# sorts null first, but an unknown total or distance belongs last.
            .ThenBy(priced => priced.Quote.Total ?? decimal.MaxValue)
            .ThenBy(priced => priced.Miles ?? double.MaxValue)
            .ThenBy(priced => priced.Quote.Restaurant, StringComparer.Ordinal)
            .Select(priced => priced.Quote)
            .ToList();

    private static Quote PriceAt(Restaurant restaurant, IReadOnlyList<PlateItem> plate)
    {
        var items = plate.Select(item => PriceItem(item, restaurant.Lines)).ToList();
        var costs = items.Where(item => item.State == ItemState.Priced).Select(item => item.Cost).ToList();
        return new Quote(
            restaurant.Id,
            items,
            Total: costs.Count > 0 ? costs.Sum() : null,
            Complete: costs.Count == items.Count);
    }

    private static QuoteItem PriceItem(PlateItem item, IReadOnlyList<MenuLine> lines)
    {
        // A roll is another dish, so only fish on rice or on its own answers.
        var fitting = lines
            .Where(line => Answers(line.Cut, item.Cut) && line.Style is "nigiri" or "sashimi")
            .ToList();

        var cheapest = fitting
            .Where(line => line.Price > 0 && line.Pieces > 0)
            .OrderBy(line => Cost(line, item.Pieces))
            .ThenBy(line => line.Style != "nigiri")
            .ThenBy(line => line.Id, StringComparer.Ordinal)
            .FirstOrDefault();
        if (cheapest is not null)
        {
            return new QuoteItem(
                item.Cut,
                item.Pieces,
                ItemState.Priced,
                cheapest.Id,
                OrdersNeeded(cheapest, item.Pieces),
                Cost(cheapest, item.Pieces));
        }

        // Without a number of pieces the price is shown, but never added up.
        var uncounted = fitting
            .Where(line => line.Price > 0)
            .OrderBy(line => line.Price)
            .ThenBy(line => line.Style != "nigiri")
            .ThenBy(line => line.Id, StringComparer.Ordinal)
            .FirstOrDefault();
        if (uncounted is not null)
        {
            return new QuoteItem(item.Cut, item.Pieces, ItemState.NoCount, uncounted.Id);
        }

        return fitting.Count > 0
            ? new QuoteItem(item.Cut, item.Pieces, ItemState.NoPrice, fitting[0].Id)
            : new QuoteItem(item.Cut, item.Pieces, ItemState.Missing);
    }

    private static bool Answers(string onMenu, string wanted) =>
        onMenu == wanted || (AlsoAnswers.TryGetValue(wanted, out var exact) && exact.Contains(onMenu));

    /// <summary>Rounds up: three pieces of something sold in pairs means ordering it twice.</summary>
    private static int OrdersNeeded(MenuLine line, int pieces) =>
        (int)Math.Ceiling(pieces / (decimal)line.Pieces!.Value);

    private static decimal Cost(MenuLine line, int pieces) => OrdersNeeded(line, pieces) * line.Price!.Value;

    private static int Count(Quote quote, ItemState state) => quote.Items.Count(item => item.State == state);
}
