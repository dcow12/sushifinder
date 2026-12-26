using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;

namespace SushiPricing.Tests;

/// <summary>Asks the running service over HTTP, the way the Python side does.</summary>
public class PricingTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient client = factory.CreateClient();

    // The Python tests read the same file.
    private static readonly JsonArray Cases =
        JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "pricing-cases.json")))!["cases"]!.AsArray();

    public static TheoryData<string> CaseNames => new(Cases.Select(example => (string)example!["name"]!));

    [Theory]
    [MemberData(nameof(CaseNames))]
    public async Task Prices_the_shared_cases(string name)
    {
        var example = Cases.Single(example => (string)example!["name"]! == name)!;

        var response = await client.PostAsJsonAsync("/quotes", example);

        response.EnsureSuccessStatusCode();
        var answer = await response.Content.ReadFromJsonAsync<JsonNode>();
        // Compares numbers by value, so 48 and 48.00 are the same amount.
        Assert.True(
            JsonNode.DeepEquals(example["quotes"], answer!["quotes"]),
            $"Expected {example["quotes"]}\nbut got {answer["quotes"]}");
    }

    [Theory]
    [InlineData("""{"plate": [], "restaurants": []}""")]
    [InlineData("""{"plate": [{"cut": "salmon", "pieces": 0}], "restaurants": []}""")]
    [InlineData("""{"plate": [{"cut": "salmon", "pieces": 1}]}""")]
    [InlineData("""{"plate": [{"cut": "salmon", "pieces": 1}], "restaurants": null}""")]
    [InlineData("not json")]
    public async Task Refuses_a_plate_it_cannot_price(string body)
    {
        var response = await client.PostAsync("/quotes", new StringContent(body, Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
