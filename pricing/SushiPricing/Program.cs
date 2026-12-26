using System.Diagnostics;
using SushiPricing;

var builder = WebApplication.CreateBuilder(args);
// A request without a plate or restaurants is refused, instead of arriving here as null.
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.RespectNullableAnnotations = true;
    options.SerializerOptions.RespectRequiredConstructorParameters = true;
});
var app = builder.Build();

app.MapPost("/quotes", (PriceRequest request, ILogger<Program> log) =>
{
    if (request.Plate.Count == 0 || request.Plate.Any(item => item.Pieces < 1))
    {
        return Results.BadRequest("A plate needs at least one kind of fish, and one piece of each.");
    }

    var started = Stopwatch.GetTimestamp();
    var quotes = PlatePricer.PriceEverywhere(request);
    log.LogInformation(
        "Priced {Plate} at {Quoted} of {Restaurants} restaurants in {Milliseconds:0.0} ms",
        string.Join(", ", request.Plate.Select(item => $"{item.Pieces} {item.Cut}")),
        quotes.Count,
        request.Restaurants.Count,
        Stopwatch.GetElapsedTime(started).TotalMilliseconds);
    return Results.Ok(new PriceResponse(quotes));
});

app.Run();
