namespace ProjectRook.Game;

public sealed class ItemStack
{
    public string ItemId { get; }
    public int Quantity { get; set; }

    public ItemStack(string itemId, int quantity)
    {
        ItemId = itemId;
        Quantity = quantity;
    }

    public ItemStack Clone()
    {
        return new ItemStack(ItemId, Quantity);
    }
}
