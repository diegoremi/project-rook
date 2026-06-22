namespace ProjectRook.Game;

public enum InventoryError
{
    None,
    InvalidSlot,
    ItemNotFound,
    ContainerFull,
    InvalidItemForSlot,
    InsufficientQuantity,
    ItemNotStackable,
    StackFull,
    ContainerCycle,
    ItemDoesNotExist,
    NoBackpackEquipped,
    SlotOccupied,
    SameSlot,
}

public readonly record struct InventoryResult(bool Success, InventoryError Error, string? Message)
{
    public static InventoryResult Ok()
    {
        return new InventoryResult(true, InventoryError.None, null);
    }

    public static InventoryResult Fail(InventoryError error, string message)
    {
        return new InventoryResult(false, error, message);
    }
}
