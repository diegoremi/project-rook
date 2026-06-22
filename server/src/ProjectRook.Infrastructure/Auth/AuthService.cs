using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain;
using ProjectRook.Domain.Accounts;
using ProjectRook.Infrastructure.Persistence;
using ProjectRook.Infrastructure.Security;

namespace ProjectRook.Infrastructure.Auth;

public sealed class AuthService : IAuthService
{
    private const int MinPasswordLength = 8;
    private const int MaxPasswordLength = 128;
    private const int MinDisplayNameLength = 2;
    private const int MaxDisplayNameLength = 64;
    private const int MaxEmailLength = 254;
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(7);

    private readonly RookDbContext _db;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IClock _clock;

    public AuthService(RookDbContext db, IPasswordHasher passwordHasher, IClock clock)
    {
        _db = db;
        _passwordHasher = passwordHasher;
        _clock = clock;
    }

    public async Task<AuthResult> RegisterAsync(
        string email,
        string password,
        string displayName,
        CancellationToken cancellationToken = default)
    {
        string normalizedEmail = NormalizeEmail(email);
        string trimmedName = displayName.Trim();

        if (!IsValidEmail(normalizedEmail))
        {
            return AuthResult.Fail("Email is not valid.");
        }

        if (password.Length < MinPasswordLength || password.Length > MaxPasswordLength)
        {
            return AuthResult.Fail($"Password must be between {MinPasswordLength} and {MaxPasswordLength} characters.");
        }

        if (trimmedName.Length < MinDisplayNameLength || trimmedName.Length > MaxDisplayNameLength)
        {
            return AuthResult.Fail($"Display name must be between {MinDisplayNameLength} and {MaxDisplayNameLength} characters.");
        }

        bool emailExists = await _db.Accounts
            .AnyAsync(a => a.Email == normalizedEmail, cancellationToken);
        if (emailExists)
        {
            return AuthResult.Fail("Email is already registered.");
        }

        (string hash, string salt) = _passwordHasher.Hash(password);
        Account account = Account.Create(
            normalizedEmail,
            trimmedName,
            hash,
            salt,
            _clock.UtcNow);

        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(cancellationToken);

        return await IssueSessionAsync(account, cancellationToken);
    }

    public async Task<AuthResult> LoginAsync(string email, string password, CancellationToken cancellationToken = default)
    {
        string normalizedEmail = NormalizeEmail(email);

        Account? account = await _db.Accounts
            .FirstOrDefaultAsync(a => a.Email == normalizedEmail, cancellationToken);

        if (account is null)
        {
            return AuthResult.Fail("Invalid email or password.");
        }

        if (!_passwordHasher.Verify(password, account.PasswordSalt, account.PasswordHash))
        {
            return AuthResult.Fail("Invalid email or password.");
        }

        account.LastLoginAt = _clock.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);

        return await IssueSessionAsync(account, cancellationToken);
    }

    public async Task<Account?> ValidateTokenAsync(string token, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return null;
        }

        AccountSession? session = await _db.AccountSessions
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Token == token, cancellationToken);

        if (session is null)
        {
            return null;
        }

        if (session.IsExpired(_clock.UtcNow))
        {
            return null;
        }

        Account? account = await _db.Accounts
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == session.AccountId, cancellationToken);

        return account;
    }

    public async Task RevokeTokenAsync(string token, CancellationToken cancellationToken = default)
    {
        AccountSession? session = await _db.AccountSessions
            .FirstOrDefaultAsync(s => s.Token == token, cancellationToken);
        if (session is null)
        {
            return;
        }

        _db.AccountSessions.Remove(session);
        await _db.SaveChangesAsync(cancellationToken);
    }

    private async Task<AuthResult> IssueSessionAsync(Account account, CancellationToken cancellationToken)
    {
        AccountSession session = AccountSession.Create(account.Id, SessionLifetime, _clock.UtcNow);
        _db.AccountSessions.Add(session);
        await _db.SaveChangesAsync(cancellationToken);
        return AuthResult.Ok(account.Id, account.DisplayName, session.Token, session.ExpiresAt);
    }

    private static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    private static bool IsValidEmail(string email)
    {
        if (email.Length == 0 || email.Length > MaxEmailLength)
        {
            return false;
        }

        int atIndex = email.IndexOf('@');
        if (atIndex <= 0 || atIndex == email.Length - 1)
        {
            return false;
        }

        if (email.IndexOf('@', atIndex + 1) >= 0)
        {
            return false;
        }

        foreach (char c in email)
        {
            if (c <= ' ' || c == '\t' || c == '\n' || c == '\r')
            {
                return false;
            }
        }

        return true;
    }
}
