using System.Text.Json.Serialization;

namespace SushiPricing;

// What the caller sends: one plate, and the menu lines of every restaurant to price it at.

public record PriceRequest(IReadOnlyList<PlateItem> Plate, IReadOnlyList<Restaurant> Restaurants);

public record PlateItem(string Cut, int Pieces);

/// <param name="Miles">Distance from the visitor. Null when nobody said where they are.</param>
public record Restaurant(string Id, IReadOnlyList<MenuLine> Lines, double? Miles = null);

/// <param name="Price">As printed. Null when the menu gives no price.</param>
/// <param name="Pieces">Null when the menu does not say how many pieces the price is for.</param>
public record MenuLine(string Id, string Cut, string Style, decimal? Price = null, int? Pieces = null);

// What it gets back: one quote for each restaurant that lists some of the plate, best first.

public record PriceResponse(IReadOnlyList<Quote> Quotes);

/// <param name="Total">Cost of the priced items. Null when there are none.</param>
/// <param name="Complete">Whether the total covers the whole plate.</param>
public record Quote(string Restaurant, IReadOnlyList<QuoteItem> Items, decimal? Total, bool Complete);

/// <param name="Line">The menu line that answers this item.</param>
/// <param name="Orders">How many times to order it, because menus sell pieces in sets.</param>
public record QuoteItem(
    string Cut,
    int Pieces,
    ItemState State,
    string? Line = null,
    int? Orders = null,
    decimal? Cost = null);

[JsonConverter(typeof(JsonStringEnumConverter<ItemState>))]
public enum ItemState
{
    [JsonStringEnumMemberName("priced")]
    Priced,

    /// <summary>There is a price, but the menu does not say for how many pieces.</summary>
    [JsonStringEnumMemberName("no-count")]
    NoCount,

    [JsonStringEnumMemberName("no-price")]
    NoPrice,

    [JsonStringEnumMemberName("missing")]
    Missing,
}
