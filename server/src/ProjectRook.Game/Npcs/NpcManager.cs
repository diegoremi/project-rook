using ProjectRook.Domain;

namespace ProjectRook.Game.Npcs;

public sealed class NpcManager
{
    private readonly Dictionary<string, NpcInstance> _npcs = new();
    private readonly object _lock = new();

    public IReadOnlyList<NpcInstance> Npcs
    {
        get
        {
            lock (_lock)
            {
                return _npcs.Values.ToList();
            }
        }
    }

    public void Register(NpcInstance npc)
    {
        if (npc is null)
        {
            throw new ArgumentNullException(nameof(npc));
        }

        lock (_lock)
        {
            if (_npcs.ContainsKey(npc.Id))
            {
                throw new InvalidOperationException($"NPC '{npc.Id}' is already registered.");
            }
            _npcs[npc.Id] = npc;
        }
    }

    public NpcInstance? Get(string npcId)
    {
        if (string.IsNullOrWhiteSpace(npcId))
        {
            return null;
        }

        lock (_lock)
        {
            return _npcs.GetValueOrDefault(npcId);
        }
    }

    public IReadOnlyList<NpcInstance> GetInRange(Position source, int radius)
    {
        lock (_lock)
        {
            return _npcs.Values
                .Where(n => InterestArea.IsInRange(source, n.Position, radius))
                .ToList();
        }
    }
}
