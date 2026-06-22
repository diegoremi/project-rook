using DotNet.Testcontainers.Builders;
using ProjectRook.Infrastructure.Persistence;
using Testcontainers.PostgreSql;
using Xunit;

namespace ProjectRook.IntegrationTests;

public sealed class PostgresFixture : IAsyncLifetime
{
    public PostgreSqlContainer? Container { get; private set; }
    public string ConnectionString { get; private set; } = string.Empty;
    public bool IsAvailable { get; private set; }

    public async Task InitializeAsync()
    {
        if (!await IsDockerAvailableAsync())
        {
            IsAvailable = false;
            return;
        }

        try
        {
            Container = new PostgreSqlBuilder()
                .WithImage("postgres:16-alpine")
                .WithDatabase("project_rook_test")
                .WithUsername("rook_test")
                .WithPassword("rook_test")
                .WithCleanUp(true)
                .Build();

            await Container.StartAsync();
            ConnectionString = Container.GetConnectionString();
            IsAvailable = true;
        }
        catch
        {
            IsAvailable = false;
        }
    }

    public async Task DisposeAsync()
    {
        if (Container is not null)
        {
            await Container.DisposeAsync();
        }
    }

    private static async Task<bool> IsDockerAvailableAsync()
    {
        try
        {
            using var client = new Docker.DotNet.DockerClientConfiguration(
                new Uri("unix:///var/run/docker.sock"))
                .CreateClient();
            await client.System.PingAsync();
            return true;
        }
        catch
        {
            return false;
        }
    }
}

[CollectionDefinition("Postgres")]
public sealed class PostgresCollection : ICollectionFixture<PostgresFixture>
{
}
