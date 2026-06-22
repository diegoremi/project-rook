using System.Collections.Concurrent;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Game.Quests;

namespace ProjectRook.Api.Sessions;

public sealed class SessionStore
{
    private readonly ConcurrentDictionary<string, GuestSession> _sessionsByConnection = new();
    private readonly ConcurrentDictionary<Guid, string> _connectionByCharacter = new();
    private readonly HashSet<string> _dirtyConnectionIds = new();
    private readonly object _dirtyLock = new();
    private readonly GameMap _map;
    private readonly Dictionary<string, ItemDefinition> _itemDefinitions;
    private readonly Dictionary<string, QuestDefinition> _questDefinitions;

    public SessionStore(
        GameMap map,
        Dictionary<string, ItemDefinition> itemDefinitions,
        Dictionary<string, QuestDefinition> questDefinitions)
    {
        _map = map;
        _itemDefinitions = itemDefinitions;
        _questDefinitions = questDefinitions;
    }

    public GuestSession CreateForCharacter(Character character, string connectionId)
    {
        string colorHex = PlayerIdentity.GenerateColor(character.Id.ToString());
        GuestSession session = GuestSession.FromCharacter(character, colorHex, _itemDefinitions, _questDefinitions);
        _sessionsByConnection[connectionId] = session;
        _connectionByCharacter[character.Id] = connectionId;
        return session;
    }

    public bool TryGet(string connectionId, out GuestSession? session)
    {
        return _sessionsByConnection.TryGetValue(connectionId, out session);
    }

    public IReadOnlyCollection<GuestSession> GetAll()
    {
        return _sessionsByConnection.Values.ToArray();
    }

    public IReadOnlyList<(string ConnectionId, GuestSession Session)> GetAllWithConnectionIds()
    {
        return _sessionsByConnection
            .Select(p => (p.Key, p.Value))
            .ToList();
    }

    public string? GetConnectionId(string playerId)
    {
        foreach (var pair in _sessionsByConnection)
        {
            if (pair.Value.PlayerId == playerId)
            {
                return pair.Key;
            }
        }
        return null;
    }

    public bool IsCharacterActive(Guid characterId)
    {
        return _connectionByCharacter.ContainsKey(characterId);
    }

    public Guid? GetActiveCharacterId(string connectionId)
    {
        if (_sessionsByConnection.TryGetValue(connectionId, out GuestSession? session) && session is not null)
        {
            return session.CharacterId;
        }
        return null;
    }

    public void MarkDirty(string connectionId)
    {
        lock (_dirtyLock)
        {
            _dirtyConnectionIds.Add(connectionId);
        }
    }

    public IReadOnlyList<GuestSession> TakeDirtySessions()
    {
        lock (_dirtyLock)
        {
            var result = new List<GuestSession>(_dirtyConnectionIds.Count);
            foreach (string connId in _dirtyConnectionIds)
            {
                if (_sessionsByConnection.TryGetValue(connId, out GuestSession? session) && session is not null)
                {
                    result.Add(session);
                }
            }
            _dirtyConnectionIds.Clear();
            return result;
        }
    }

    public void Remove(string connectionId)
    {
        if (_sessionsByConnection.TryRemove(connectionId, out GuestSession? session))
        {
            _connectionByCharacter.TryRemove(session.CharacterId, out _);
        }
        lock (_dirtyLock)
        {
            _dirtyConnectionIds.Remove(connectionId);
        }
    }

    public int ActiveSessionCount => _sessionsByConnection.Count;
}
