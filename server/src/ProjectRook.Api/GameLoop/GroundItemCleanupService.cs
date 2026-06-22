using Microsoft.AspNetCore.SignalR;
using ProjectRook.Api.Hubs;
using ProjectRook.Domain;
using ProjectRook.Game.World;

namespace ProjectRook.Api.GameLoop;

/// <summary>
/// Periodically reaps ground items whose TTL has expired and broadcasts
/// the removal to all connected clients. Runs as a hosted service so the
/// cleanup is decoupled from the game tick loop.
/// </summary>
public sealed class GroundItemCleanupService : BackgroundService
{
    private readonly GroundItemManager _groundItemManager;
    private readonly IHubContext<GameHub> _hubContext;
    private readonly IClock _clock;
    private readonly ILogger<GroundItemCleanupService> _logger;
    private readonly TimeSpan _interval;

    public GroundItemCleanupService(
        GroundItemManager groundItemManager,
        IHubContext<GameHub> hubContext,
        IClock clock,
        ILogger<GroundItemCleanupService> logger,
        IConfiguration configuration)
    {
        _groundItemManager = groundItemManager;
        _hubContext = hubContext;
        _clock = clock;
        _logger = logger;
        int seconds = configuration.GetValue("GroundItems:CleanupIntervalSeconds", 60);
        _interval = TimeSpan.FromSeconds(Math.Max(10, seconds));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Ground item cleanup service started. Interval: {Interval}s", _interval.TotalSeconds);

        TimeSpan ttl = TimeSpan.FromMinutes(GroundItemManager.DefaultTtlMinutes);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(_interval, stoppingToken);
            }
            catch (TaskCanceledException)
            {
                break;
            }

            try
            {
                IReadOnlyList<GroundItem> expired = _groundItemManager.CleanupExpired(_clock.UtcNow, ttl);
                if (expired.Count > 0)
                {
                    foreach (GroundItem item in expired)
                    {
                        await _hubContext.Clients.All.SendAsync(
                            "GroundItemRemoved",
                            new ProjectRook.Api.Contracts.GroundItemRemovedEvent(item.Id),
                            stoppingToken);
                    }
                    _logger.LogDebug("Ground item cleanup reaped {Count} expired item(s).", expired.Count);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during ground item cleanup.");
            }
        }

        _logger.LogInformation("Ground item cleanup service stopped.");
    }
}
