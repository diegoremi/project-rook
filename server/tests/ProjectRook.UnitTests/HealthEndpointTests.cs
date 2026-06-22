using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class HealthEndpointTests : IClassFixture<HealthEndpointTests.NoDbFactory>
{
    private readonly HttpClient _client;

    public HealthEndpointTests(NoDbFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Health_returns_ok_and_healthy_body()
    {
        HttpResponseMessage response = await _client.GetAsync("/health");

        response.StatusCode.Should().Be(HttpStatusCode.OK);

        string body = await response.Content.ReadAsStringAsync();
        body.Should().Be("Healthy");
    }

    public sealed class NoDbFactory : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseSetting("Persistence:ApplyMigrationsOnStartup", "false");
            builder.UseSetting("ConnectionStrings:Postgres", "Host=localhost;Port=65535;Database=none;Username=none;Password=none");
        }
    }
}
