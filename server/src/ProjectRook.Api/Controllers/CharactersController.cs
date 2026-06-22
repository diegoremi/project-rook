using Microsoft.AspNetCore.Mvc;
using ProjectRook.Api.Contracts;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Infrastructure.Auth;

namespace ProjectRook.Api.Controllers;

[ApiController]
[Route("api/characters")]
public sealed class CharactersController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly ICharacterService _characterService;
    private readonly GameMap _map;
    private readonly SessionStore _sessionStore;

    public CharactersController(
        IAuthService authService,
        ICharacterService characterService,
        GameMap map,
        SessionStore sessionStore)
    {
        _authService = authService;
        _characterService = characterService;
        _map = map;
        _sessionStore = sessionStore;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CharacterSummaryResponse>>> ListAsync(
        [FromHeader(Name = "Authorization")] string? authorization,
        CancellationToken cancellationToken)
    {
        Guid? accountId = await ResolveAccountIdAsync(authorization, cancellationToken);
        if (accountId is null)
        {
            return Unauthorized(new ErrorResponse("Invalid or expired token."));
        }

        IReadOnlyList<CharacterSummary> characters = await _characterService.ListAsync(accountId.Value, cancellationToken);
        return Ok(characters.Select(c => new CharacterSummaryResponse(
            c.Id, c.Name, c.Level, c.Health, c.MaxHealth, c.Experience, c.LastSavedAt)).ToArray());
    }

    [HttpPost]
    public async Task<ActionResult<CharacterSummaryResponse>> CreateAsync(
        [FromHeader(Name = "Authorization")] string? authorization,
        [FromBody] CreateCharacterRequest request,
        CancellationToken cancellationToken)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new ErrorResponse("Character name is required."));
        }

        Guid? accountId = await ResolveAccountIdAsync(authorization, cancellationToken);
        if (accountId is null)
        {
            return Unauthorized(new ErrorResponse("Invalid or expired token."));
        }

        CharacterCreationResult result = await _characterService.CreateAsync(
            accountId.Value,
            request.Name,
            _map.SpawnPosition,
            GuestSession.BaseMaxHealth,
            cancellationToken);

        if (!result.Success)
        {
            return Conflict(new ErrorResponse(result.Error ?? "Cannot create character."));
        }

        Character? character = await _characterService.GetAsync(result.CharacterId!.Value, cancellationToken);
        if (character is null)
        {
            return StatusCode(500, new ErrorResponse("Character was created but cannot be loaded."));
        }

        return Created($"/api/characters/{character.Id}",
            new CharacterSummaryResponse(
                character.Id, character.Name, character.Level, character.Health, character.MaxHealth,
                character.Experience, character.LastSavedAt));
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<CharacterSummaryResponse>> GetAsync(
        Guid id,
        [FromHeader(Name = "Authorization")] string? authorization,
        CancellationToken cancellationToken)
    {
        Guid? accountId = await ResolveAccountIdAsync(authorization, cancellationToken);
        if (accountId is null)
        {
            return Unauthorized(new ErrorResponse("Invalid or expired token."));
        }

        CharacterLoadResult result = await _characterService.LoadAsync(accountId.Value, id, cancellationToken);
        if (!result.Success || result.Character is null)
        {
            return NotFound(new ErrorResponse(result.Error ?? "Character not found."));
        }

        Character c = result.Character;
        return Ok(new CharacterSummaryResponse(
            c.Id, c.Name, c.Level, c.Health, c.MaxHealth, c.Experience, c.LastSavedAt));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteAsync(
        Guid id,
        [FromHeader(Name = "Authorization")] string? authorization,
        CancellationToken cancellationToken)
    {
        Guid? accountId = await ResolveAccountIdAsync(authorization, cancellationToken);
        if (accountId is null)
        {
            return Unauthorized(new ErrorResponse("Invalid or expired token."));
        }

        bool deleted = await _characterService.DeleteAsync(accountId.Value, id, cancellationToken);
        return deleted ? NoContent() : NotFound(new ErrorResponse("Character not found."));
    }

    private async Task<Guid?> ResolveAccountIdAsync(string? authorization, CancellationToken cancellationToken)
    {
        string? token = ExtractToken(authorization);
        if (token is null)
        {
            return null;
        }

        ProjectRook.Domain.Accounts.Account? account = await _authService.ValidateTokenAsync(token, cancellationToken);
        return account?.Id;
    }

    private static string? ExtractToken(string? authorization)
    {
        if (string.IsNullOrWhiteSpace(authorization))
        {
            return null;
        }

        const string prefix = "Bearer ";
        if (authorization.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            return authorization[prefix.Length..].Trim();
        }

        return authorization.Trim();
    }
}
