namespace ProjectRook.Api.Contracts;

public sealed record RegisterRequest(string Email, string Password, string DisplayName);

public sealed record LoginRequest(string Email, string Password);

public sealed record LogoutRequest(string Token);

public sealed record AccountInfoResponse(Guid AccountId, string DisplayName, string Token, DateTimeOffset ExpiresAt);

public sealed record ErrorResponse(string Error);

public sealed record CreateCharacterRequest(string Name);

public sealed record CharacterSummaryResponse(
    Guid Id,
    string Name,
    int Level,
    int Health,
    int MaxHealth,
    int Experience,
    DateTimeOffset? LastSavedAt);
