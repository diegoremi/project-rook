namespace ProjectRook.Infrastructure.Auth;

public sealed record AuthResult(
    bool Success,
    string? Error,
    Guid? AccountId,
    string? DisplayName,
    string? Token,
    DateTimeOffset? ExpiresAt)
{
    public static AuthResult Ok(Guid accountId, string displayName, string token, DateTimeOffset expiresAt)
        => new(true, null, accountId, displayName, token, expiresAt);

    public static AuthResult Fail(string error)
        => new(false, error, null, null, null, null);
}

public sealed record CharacterSummary(
    Guid Id,
    string Name,
    int Level,
    int Health,
    int MaxHealth,
    int Experience,
    DateTimeOffset? LastSavedAt);

public sealed record CharacterCreationResult(bool Success, string? Error, Guid? CharacterId)
{
    public static CharacterCreationResult Ok(Guid id) => new(true, null, id);
    public static CharacterCreationResult Fail(string error) => new(false, error, null);
}

public sealed record CharacterLoadResult(bool Success, string? Error, Domain.Characters.Character? Character)
{
    public static CharacterLoadResult Ok(Domain.Characters.Character character) => new(true, null, character);
    public static CharacterLoadResult Fail(string error) => new(false, error, null);
}
