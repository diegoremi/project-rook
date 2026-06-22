namespace ProjectRook.Infrastructure.Security;

public interface IPasswordHasher
{
    (string Hash, string Salt) Hash(string password);
    bool Verify(string password, string salt, string hash);
}
