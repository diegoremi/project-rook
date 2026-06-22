using System.Security.Cryptography;
using Microsoft.AspNetCore.Cryptography.KeyDerivation;

namespace ProjectRook.Infrastructure.Security;

public sealed class Pbkdf2PasswordHasher : IPasswordHasher
{
    private const int SaltBytes = 16;
    private const int HashBytes = 32;
    private const int Iterations = 100_000;
    private const KeyDerivationPrf Prf = KeyDerivationPrf.HMACSHA256;

    public (string Hash, string Salt) Hash(string password)
    {
        ArgumentException.ThrowIfNullOrEmpty(password);

        byte[] saltBytes = RandomNumberGenerator.GetBytes(SaltBytes);
        string salt = Convert.ToBase64String(saltBytes);
        string hash = Derive(password, saltBytes);
        return (hash, salt);
    }

    public bool Verify(string password, string salt, string hash)
    {
        if (string.IsNullOrEmpty(password) || string.IsNullOrEmpty(salt) || string.IsNullOrEmpty(hash))
        {
            return false;
        }

        byte[] saltBytes;
        try
        {
            saltBytes = Convert.FromBase64String(salt);
        }
        catch (FormatException)
        {
            return false;
        }

        string candidate = Derive(password, saltBytes);
        return CryptographicOperations.FixedTimeEquals(
            Convert.FromBase64String(candidate),
            Convert.FromBase64String(hash));
    }

    private static string Derive(string password, byte[] salt)
    {
        byte[] hashBytes = KeyDerivation.Pbkdf2(
            password: password,
            salt: salt,
            prf: Prf,
            iterationCount: Iterations,
            numBytesRequested: HashBytes);
        return Convert.ToBase64String(hashBytes);
    }
}
