using Microsoft.EntityFrameworkCore;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Infrastructure.Auth;
using ProjectRook.Infrastructure.Persistence;

namespace ProjectRook.Api.GameLoop;

public sealed class CharacterSaveService : BackgroundService
{
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<CharacterSaveService> _logger;
    private readonly TimeSpan _saveInterval;

    public CharacterSaveService(
        IServiceProvider serviceProvider,
        ILogger<CharacterSaveService> logger,
        IConfiguration configuration)
    {
        _serviceProvider = serviceProvider;
        _logger = logger;
        int seconds = configuration.GetValue("Persistence:SaveIntervalSeconds", 30);
        _saveInterval = TimeSpan.FromSeconds(Math.Max(5, seconds));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Character save service started. Interval: {Interval}s", _saveInterval.TotalSeconds);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(_saveInterval, stoppingToken);
            }
            catch (TaskCanceledException)
            {
                break;
            }

            try
            {
                using IServiceScope scope = _serviceProvider.CreateScope();
                SessionStore sessionStore = scope.ServiceProvider.GetRequiredService<SessionStore>();
                await SaveDirtySessionsAsync(sessionStore, scope.ServiceProvider, stoppingToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during periodic character save.");
            }
        }

        _logger.LogInformation("Character save service stopped.");
    }

    private async Task SaveDirtySessionsAsync(
        SessionStore sessionStore,
        IServiceProvider sp,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<GuestSession> dirty = sessionStore.TakeDirtySessions();
        if (dirty.Count == 0)
        {
            return;
        }

        RookDbContext db = sp.GetRequiredService<RookDbContext>();
        ICharacterService characterService = sp.GetRequiredService<ICharacterService>();
        IClock clock = sp.GetRequiredService<IClock>();

        foreach (GuestSession session in dirty)
        {
            try
            {
                Character? character = await db.Characters
                    .FirstOrDefaultAsync(c => c.Id == session.CharacterId, cancellationToken);
                if (character is null)
                {
                    continue;
                }

                session.WriteTo(character);
                character.LastSavedAt = clock.UtcNow;
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to save character {CharacterId} (connection {ConnectionId}).",
                    session.CharacterId, session.PlayerId);
                string? connId = FindConnectionIdForCharacter(sessionStore, session.CharacterId);
                if (connId is not null)
                {
                    sessionStore.MarkDirty(connId);
                }
            }
        }

        _logger.LogDebug("Periodic save: saved {Count} dirty character(s).", dirty.Count);
    }

    private static string? FindConnectionIdForCharacter(SessionStore sessionStore, Guid characterId)
    {
        foreach (var (connId, session) in sessionStore.GetAllWithConnectionIds())
        {
            if (session.CharacterId == characterId)
            {
                return connId;
            }
        }
        return null;
    }
}
