namespace ProjectRook.Domain;

public static class PlayerIdentity
{
    private static readonly string[] ColorPalette =
    [
        "#eac54f",
        "#58a6ff",
        "#f778ba",
        "#56d364",
        "#ff7b72",
        "#bc8cff",
        "#79c0ff",
        "#ffa657",
        "#d2a8ff",
        "#7ee787",
    ];

    public static string GenerateDisplayName(string playerId)
    {
        string suffix = playerId.Length >= 4 ? playerId[^4..] : playerId;
        return $"Guest-{suffix}";
    }

    public static string GenerateColor(string playerId)
    {
        int hash = GetHashCode(playerId);
        int index = Math.Abs(hash) % ColorPalette.Length;
        return ColorPalette[index];
    }

    private static int GetHashCode(string value)
    {
        unchecked
        {
            int hash = 17;
            foreach (char c in value)
            {
                hash = (hash * 31) + c;
            }
            return hash;
        }
    }
}
