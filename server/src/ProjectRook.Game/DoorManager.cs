using ProjectRook.Domain;
using ProjectRook.Game.Quests;

namespace ProjectRook.Game;

public sealed class DoorManager : IDoorStateProvider
{
    private readonly IReadOnlyDictionary<string, DoorPlacement> _byId;
    private readonly HashSet<string> _unlocked = new();

    public DoorManager(IEnumerable<DoorPlacement> placements)
        : this(placements, Array.Empty<string>())
    {
    }

    public DoorManager(IEnumerable<DoorPlacement> placements, IEnumerable<string> initiallyUnlocked)
    {
        var map = new Dictionary<string, DoorPlacement>();
        foreach (DoorPlacement placement in placements)
        {
            map[placement.DoorId] = placement;
        }
        _byId = map;

        foreach (string doorId in initiallyUnlocked)
        {
            if (string.IsNullOrWhiteSpace(doorId))
            {
                continue;
            }
            if (_byId.ContainsKey(doorId))
            {
                _unlocked.Add(doorId);
            }
        }
    }

    public IReadOnlyList<string> DoorIds => _byId.Keys.ToList();

    public IReadOnlyList<DoorPlacement> AllPlacements => _byId.Values.ToList();

    public bool Contains(string doorId) => _byId.ContainsKey(doorId);

    public Position GetPosition(string doorId) => _byId[doorId].Position;

    public bool IsUnlocked(string doorId) => _unlocked.Contains(doorId);

    public string? GetDoorIdAt(Position position)
    {
        foreach (KeyValuePair<string, DoorPlacement> kvp in _byId)
        {
            if (kvp.Value.Position.Equals(position))
            {
                return kvp.Key;
            }
        }
        return null;
    }

    public bool Blocks(Position tile)
    {
        string? doorId = GetDoorIdAt(tile);
        return doorId is not null && !_unlocked.Contains(doorId);
    }

    public bool Unlock(string doorId)
    {
        if (!_byId.ContainsKey(doorId))
        {
            return false;
        }
        return _unlocked.Add(doorId);
    }
}
