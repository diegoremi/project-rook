using ProjectRook.Domain;

namespace ProjectRook.Game.World;

/// <summary>
/// Tracks items dropped by players onto the ground. Each ground item is a
/// loose stack at a single tile. Anyone within range can pick it up. Items
/// expire after <see cref="DefaultTtlMinutes"/> minutes and are reaped by
/// a periodic cleanup task.
/// </summary>
public sealed class GroundItemManager
{
    public const int DefaultTtlMinutes = 30;

    private readonly object _lock = new();
    private readonly Dictionary<string, GroundItem> _items = new(StringComparer.Ordinal);

    public GroundItem Create(string itemId, int quantity, Position position, string ownerPlayerId, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(itemId))
        {
            throw new ArgumentException("Item id must be non-empty.", nameof(itemId));
        }

        if (quantity <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(quantity), "Quantity must be positive.");
        }

        if (string.IsNullOrWhiteSpace(ownerPlayerId))
        {
            throw new ArgumentException("Owner player id must be non-empty.", nameof(ownerPlayerId));
        }

        GroundItem item = new(
            Id: Guid.NewGuid().ToString("N"),
            ItemId: itemId,
            Quantity: quantity,
            Position: position,
            OwnerPlayerId: ownerPlayerId,
            CreatedAtUtc: now);

        lock (_lock)
        {
            _items[item.Id] = item;
        }
        return item;
    }

    public GroundItem? Get(string id)
    {
        lock (_lock)
        {
            return _items.GetValueOrDefault(id);
        }
    }

    public bool Remove(string id)
    {
        lock (_lock)
        {
            return _items.Remove(id);
        }
    }

    public IReadOnlyList<GroundItem> GetInRange(Position source, int radius)
    {
        lock (_lock)
        {
            return _items.Values
                .Where(i => ChebyshevDistance(i.Position, source) <= radius)
                .ToList();
        }
    }

    public IReadOnlyList<GroundItem> CleanupExpired(DateTimeOffset now, TimeSpan ttl)
    {
        lock (_lock)
        {
            List<GroundItem> expired = _items.Values
                .Where(i => now - i.CreatedAtUtc >= ttl)
                .ToList();
            foreach (GroundItem item in expired)
            {
                _items.Remove(item.Id);
            }
            return expired;
        }
    }

    public int Count
    {
        get
        {
            lock (_lock)
            {
                return _items.Count;
            }
        }
    }

    public IReadOnlyList<GroundItem> Snapshot()
    {
        lock (_lock)
        {
            return _items.Values.ToList();
        }
    }

    private static int ChebyshevDistance(Position a, Position b)
    {
        return Math.Max(Math.Abs(a.X - b.X), Math.Abs(a.Y - b.Y));
    }
}
