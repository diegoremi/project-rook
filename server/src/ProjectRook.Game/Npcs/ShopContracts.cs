namespace ProjectRook.Game.Npcs;

public sealed record ShopItemInfo(
    string ItemId,
    string Name,
    int BuyPrice,
    int SellPrice,
    string Category,
    string? EquipmentSlot,
    bool Stackable,
    int MaxStack);

public enum ShopError
{
    None,
    UnknownShop,
    ItemNotInCatalog,
    ItemNotForSale,
    InsufficientFunds,
    InsufficientQuantity,
    BackpackFull,
    UnknownItem,
    InvalidQuantity,
}

public sealed record ShopResult(
    bool Success,
    ShopError Error,
    string? Message,
    int? PriceCharged,
    int? PricePaid)
{
    public static ShopResult Ok(int priceCharged) =>
        new(true, ShopError.None, null, priceCharged, null);

    public static ShopResult OkWithPayout(int pricePaid) =>
        new(true, ShopError.None, null, null, pricePaid);

    public static ShopResult Fail(ShopError error, string message) =>
        new(false, error, message, null, null);
}
