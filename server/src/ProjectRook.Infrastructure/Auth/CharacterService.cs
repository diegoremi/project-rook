using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Infrastructure.Persistence;

namespace ProjectRook.Infrastructure.Auth;

public sealed class CharacterService : ICharacterService
{
    private const int MinNameLength = 3;
    private const int MaxNameLength = 24;
    private const string StartingBackpackItemId = "worn-backpack";
    private const int StartingBackpackCapacity = 20;
    private static readonly Regex NamePattern = new("^[A-Za-z][A-Za-z0-9 _'-]{2,23}$", RegexOptions.Compiled);

    private readonly RookDbContext _db;
    private readonly IClock _clock;

    public CharacterService(RookDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<IReadOnlyList<CharacterSummary>> ListAsync(Guid accountId, CancellationToken cancellationToken = default)
    {
        return await _db.Characters
            .AsNoTracking()
            .Where(c => c.AccountId == accountId)
            .OrderBy(c => c.CreatedAt)
            .Select(c => new CharacterSummary(
                c.Id,
                c.Name,
                c.Level,
                c.Health,
                c.MaxHealth,
                c.Experience,
                c.LastSavedAt))
            .ToListAsync(cancellationToken);
    }

    public async Task<CharacterCreationResult> CreateAsync(
        Guid accountId,
        string name,
        Position spawnPosition,
        int maxHealth,
        CancellationToken cancellationToken = default)
    {
        string trimmed = name.Trim();
        if (!IsValidName(trimmed))
        {
            return CharacterCreationResult.Fail(
                $"Character name must be {MinNameLength}-{MaxNameLength} characters and start with a letter.");
        }

        bool exists = await _db.Characters
            .AnyAsync(c => c.Name.ToLower() == trimmed.ToLower(), cancellationToken);
        if (exists)
        {
            return CharacterCreationResult.Fail("Character name is already taken.");
        }

        if (maxHealth <= 0)
        {
            maxHealth = 100;
        }

        CharacterInventorySnapshot starting = CharacterInventorySerializer.CreateStartingSnapshot(
            StartingBackpackItemId,
            StartingBackpackCapacity);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(starting);

        Character character = Character.CreateNew(
            accountId,
            trimmed,
            spawnPosition,
            maxHealth,
            equipmentJson,
            backpackJson,
            _clock.UtcNow);

        _db.Characters.Add(character);

        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return CharacterCreationResult.Fail("Character name is already taken.");
        }

        return CharacterCreationResult.Ok(character.Id);
    }

    public async Task<CharacterLoadResult> LoadAsync(
        Guid accountId,
        Guid characterId,
        CancellationToken cancellationToken = default)
    {
        Character? character = await _db.Characters
            .FirstOrDefaultAsync(c => c.Id == characterId, cancellationToken);

        if (character is null)
        {
            return CharacterLoadResult.Fail("Character does not exist.");
        }

        if (character.AccountId != accountId)
        {
            return CharacterLoadResult.Fail("Character does not belong to the account.");
        }

        return CharacterLoadResult.Ok(character);
    }

    public async Task<Character?> GetAsync(Guid characterId, CancellationToken cancellationToken = default)
    {
        return await _db.Characters
            .FirstOrDefaultAsync(c => c.Id == characterId, cancellationToken);
    }

    public async Task SaveAsync(Character character, CancellationToken cancellationToken = default)
    {
        character.LastSavedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task<bool> DeleteAsync(Guid accountId, Guid characterId, CancellationToken cancellationToken = default)
    {
        Character? character = await _db.Characters
            .FirstOrDefaultAsync(c => c.Id == characterId, cancellationToken);

        if (character is null || character.AccountId != accountId)
        {
            return false;
        }

        _db.Characters.Remove(character);
        await _db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<bool> IsNameTakenAsync(string name, CancellationToken cancellationToken = default)
    {
        string normalized = name.Trim().ToLowerInvariant();
        return await _db.Characters
            .AnyAsync(c => c.Name.ToLower() == normalized, cancellationToken);
    }

    private static bool IsValidName(string name)
    {
        if (name.Length < MinNameLength || name.Length > MaxNameLength)
        {
            return false;
        }

        return NamePattern.IsMatch(name);
    }
}
