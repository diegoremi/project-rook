namespace ProjectRook.Game.Currency;

/// <summary>
/// Static helpers for the four copper/silver/gold/platinum denominations.
/// 100c = 1s, 100s = 1g, 100g = 1p. Total 1p = 1,000,000 copper.
/// </summary>
public static class Coin
{
    public const string Copper = "copper-coin";
    public const string Silver = "silver-coin";
    public const string Gold = "gold-coin";
    public const string Platinum = "platinum-coin";

    public const int CopperPerSilver = 100;
    public const int SilverPerGold = 100;
    public const int GoldPerPlatinum = 100;

    public static readonly string[] Denominations = { Platinum, Gold, Silver, Copper };

    public static int ValueInCopper(string itemId)
    {
        return itemId switch
        {
            Platinum => CopperPerSilver * SilverPerGold * GoldPerPlatinum,
            Gold => CopperPerSilver * SilverPerGold,
            Silver => CopperPerSilver,
            Copper => 1,
            _ => 0,
        };
    }

    public static bool IsCoin(string itemId)
    {
        return itemId == Copper || itemId == Silver || itemId == Gold || itemId == Platinum;
    }

    public static string Format(int copperAmount)
    {
        int platinum = copperAmount / ValueInCopper(Platinum);
        int remainder = copperAmount % ValueInCopper(Platinum);
        int gold = remainder / ValueInCopper(Gold);
        remainder %= ValueInCopper(Gold);
        int silver = remainder / ValueInCopper(Silver);
        int copper = remainder % ValueInCopper(Silver);

        var parts = new List<string>();
        if (platinum > 0) parts.Add($"{platinum}p");
        if (gold > 0) parts.Add($"{gold}g");
        if (silver > 0) parts.Add($"{silver}s");
        if (copper > 0 || parts.Count == 0) parts.Add($"{copper}c");

        return string.Join(' ', parts);
    }
}
