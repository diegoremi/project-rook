using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using ProjectRook.Api.Contracts;
using ProjectRook.Infrastructure.Auth;

namespace ProjectRook.Api.Controllers;

[ApiController]
[Route("api/accounts")]
public sealed class AccountsController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly ILogger<AccountsController> _logger;

    public AccountsController(IAuthService authService, ILogger<AccountsController> logger)
    {
        _authService = authService;
        _logger = logger;
    }

    [HttpPost("register")]
    public async Task<ActionResult<AccountInfoResponse>> RegisterAsync(
        [FromBody] RegisterRequest request,
        CancellationToken cancellationToken)
    {
        if (request is null)
        {
            return BadRequest(new ErrorResponse("Request body is required."));
        }

        AuthResult result = await _authService.RegisterAsync(
            request.Email,
            request.Password,
            request.DisplayName,
            cancellationToken);

        if (!result.Success)
        {
            return BadRequest(new ErrorResponse(result.Error ?? "Registration failed."));
        }

        _logger.LogInformation("Account registered: {AccountId}", result.AccountId);

        return Ok(new AccountInfoResponse(
            result.AccountId!.Value,
            result.DisplayName!,
            result.Token!,
            result.ExpiresAt!.Value));
    }

    [HttpPost("login")]
    public async Task<ActionResult<AccountInfoResponse>> LoginAsync(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken)
    {
        if (request is null)
        {
            return BadRequest(new ErrorResponse("Request body is required."));
        }

        AuthResult result = await _authService.LoginAsync(
            request.Email,
            request.Password,
            cancellationToken);

        if (!result.Success)
        {
            return Unauthorized(new ErrorResponse(result.Error ?? "Invalid credentials."));
        }

        return Ok(new AccountInfoResponse(
            result.AccountId!.Value,
            result.DisplayName!,
            result.Token!,
            result.ExpiresAt!.Value));
    }

    [HttpPost("logout")]
    public async Task<IActionResult> LogoutAsync(
        [FromHeader(Name = "Authorization")] string? authorization,
        CancellationToken cancellationToken)
    {
        string? token = ExtractToken(authorization);
        if (token is null)
        {
            return BadRequest(new ErrorResponse("Authorization header with bearer token is required."));
        }

        await _authService.RevokeTokenAsync(token, cancellationToken);
        return NoContent();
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
