using System.Text.Json;

namespace ProjectRook.Game;

public sealed class ItemStackSnapshot
{
    public string ItemId { get; set; } = string.Empty;
    public int Quantity { get; set; }
}

public sealed class CharacterInventorySnapshot
{
    public Dictionary<string, ItemStackSnapshot?> Equipment { get; set; } = new();
    public string? BackpackItemId { get; set; }
    public int BackpackCapacity { get; set; }
    public List<ItemStackSnapshot?> Backpack { get; set; } = new();
}
