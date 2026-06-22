namespace ProjectRook.Game.Npcs;

public sealed record NpcDefinition(
    string Id,
    string Name,
    string Color,
    string Greeting,
    IReadOnlyDictionary<string, string> Keywords,
    string? ShopId)
{
    public const string GreetingKeyword = "hi";
    public const string FarewellKeyword = "farewell";
    public const string HelpKeyword = "help";

    public const string OpenShopAction = "__OPEN_SHOP__";
    public const string HealAction = "__HEAL__";
    public const string OpenBankAction = "__BANK__";
    public const string ConvertCoinsAction = "__CONVERT__";
}
