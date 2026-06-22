using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain.Banks;

namespace ProjectRook.Infrastructure.Persistence;

public interface IBankRepository
{
    Task<BankStorage?> GetAsync(Guid characterId, CancellationToken cancellationToken = default);
    Task<List<BankStorage>> GetAllAsync(CancellationToken cancellationToken = default);
    Task SaveAsync(BankStorage storage, CancellationToken cancellationToken = default);
    Task DeleteAsync(Guid characterId, CancellationToken cancellationToken = default);
}

public sealed class BankRepository : IBankRepository
{
    private readonly RookDbContext _db;

    public BankRepository(RookDbContext db)
    {
        _db = db;
    }

    public Task<BankStorage?> GetAsync(Guid characterId, CancellationToken cancellationToken = default)
    {
        return _db.BankStorage.FirstOrDefaultAsync(b => b.CharacterId == characterId, cancellationToken);
    }

    public Task<List<BankStorage>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        return _db.BankStorage.ToListAsync(cancellationToken);
    }

    public async Task SaveAsync(BankStorage storage, CancellationToken cancellationToken = default)
    {
        BankStorage? existing = await _db.BankStorage
            .FirstOrDefaultAsync(b => b.CharacterId == storage.CharacterId, cancellationToken);
        if (existing is null)
        {
            await _db.BankStorage.AddAsync(storage, cancellationToken);
        }
        else
        {
            existing.SlotsJson = storage.SlotsJson;
            existing.Capacity = storage.Capacity;
            existing.LastSavedAt = storage.LastSavedAt;
        }
        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task DeleteAsync(Guid characterId, CancellationToken cancellationToken = default)
    {
        BankStorage? existing = await _db.BankStorage
            .FirstOrDefaultAsync(b => b.CharacterId == characterId, cancellationToken);
        if (existing is not null)
        {
            _db.BankStorage.Remove(existing);
            await _db.SaveChangesAsync(cancellationToken);
        }
    }
}
