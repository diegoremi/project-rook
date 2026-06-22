using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProjectRook.Infrastructure.Persistence;

namespace ProjectRook.Infrastructure;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddRookPersistence(this IServiceCollection services, string connectionString)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new ArgumentException("Connection string is required.", nameof(connectionString));
        }

        services.AddDbContext<RookDbContext>(options =>
        {
            options.UseNpgsql(connectionString);
        });

        return services;
    }
}
