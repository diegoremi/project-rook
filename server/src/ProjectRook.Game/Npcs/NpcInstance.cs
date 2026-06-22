using ProjectRook.Domain;

namespace ProjectRook.Game.Npcs;

public sealed class NpcInstance
{
    public string Id { get; }
    public NpcDefinition Definition { get; }
    public Position Position { get; }

    public NpcInstance(string id, NpcDefinition definition, Position position)
    {
        Id = id;
        Definition = definition;
        Position = position;
    }
}
