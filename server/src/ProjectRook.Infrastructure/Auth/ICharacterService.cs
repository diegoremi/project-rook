using ProjectRook.Domain;
using ProjectRook.Domain.Characters;

namespace ProjectRook.Infrastructure.Auth;

public interface ICharacterService
{
    Task<IReadOnlyList<CharacterSummary>> ListAsync(Guid accountId, CancellationToken cancellationToken = default);
    Task<CharacterCreationResult> CreateAsync(
        Guid accountId,
        string name,
        Position spawnPosition,
        int maxHealth,
        CancellationToken cancellationToken = default);
    Task<CharacterLoadResult> LoadAsync(
        Guid accountId,
        Guid characterId,
        CancellationToken cancellationToken = default);
    Task<Character?> GetAsync(Guid characterId, CancellationToken cancellationToken = default);
    Task SaveAsync(Character character, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(Guid accountId, Guid characterId, CancellationToken cancellationToken = default);
    Task<bool> IsNameTakenAsync(string name, CancellationToken cancellationToken = default);
}
