using ProjectRook.Domain.Banks;
using ProjectRook.Game;
using ProjectRook.Game.Banks;
using ProjectRook.Infrastructure.Persistence;

namespace ProjectRook.Api.GameLoop;

/// <summary>
/// Loads every persisted bank on startup so the in-memory <see cref="BankService"/>
/// is hydrated. New accounts get an empty bank lazily on first OpenBank call.
/// </summary>
public sealed class BankLoadService : BackgroundService
{
    private readonly IServiceProvider _serviceProvider;
    private readonly BankService _bankService;
    private readonly ILogger<BankLoadService> _logger;

    public BankLoadService(
        IServiceProvider serviceProvider,
        BankService bankService,
        ILogger<BankLoadService> logger)
    {
        _serviceProvider = serviceProvider;
        _bankService = bankService;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Bank load service started.");

        try
        {
            using IServiceScope scope = _serviceProvider.CreateScope();
            IBankRepository repo = scope.ServiceProvider.GetRequiredService<IBankRepository>();
            List<BankStorage> all = await repo.GetAllAsync(stoppingToken);
            foreach (BankStorage storage in all)
            {
                Container bank = BankStorageSerializer.Deserialize(storage.SlotsJson, storage.Capacity);
                _bankService.Restore(storage.CharacterId, bank);
            }
            _logger.LogInformation("Loaded {Count} bank account(s) from storage.", all.Count);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to load bank storage on startup.");
        }
    }
}
