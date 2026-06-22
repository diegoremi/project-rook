using FluentAssertions;
using ProjectRook.Infrastructure.Security;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class Pbkdf2PasswordHasherTests
{
    [Fact]
    public void Hash_returns_non_empty_hash_and_salt()
    {
        var hasher = new Pbkdf2PasswordHasher();
        (string hash, string salt) = hasher.Hash("p@ssw0rd!");

        hash.Should().NotBeNullOrEmpty();
        salt.Should().NotBeNullOrEmpty();
        hash.Should().NotBe(salt);
    }

    [Fact]
    public void Hash_produces_different_salts_for_same_password()
    {
        var hasher = new Pbkdf2PasswordHasher();
        (string hash1, string salt1) = hasher.Hash("p@ssw0rd!");
        (string hash2, string salt2) = hasher.Hash("p@ssw0rd!");

        salt1.Should().NotBe(salt2);
        hash1.Should().NotBe(hash2);
    }

    [Fact]
    public void Verify_returns_true_for_correct_password()
    {
        var hasher = new Pbkdf2PasswordHasher();
        (string hash, string salt) = hasher.Hash("correct horse battery staple");

        hasher.Verify("correct horse battery staple", salt, hash).Should().BeTrue();
    }

    [Fact]
    public void Verify_returns_false_for_wrong_password()
    {
        var hasher = new Pbkdf2PasswordHasher();
        (string hash, string salt) = hasher.Hash("correct horse battery staple");

        hasher.Verify("wrong password", salt, hash).Should().BeFalse();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Hash_throws_for_null_or_empty_password(string? password)
    {
        var hasher = new Pbkdf2PasswordHasher();
        Action act = () => hasher.Hash(password!);
        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Verify_returns_false_for_corrupt_salt()
    {
        var hasher = new Pbkdf2PasswordHasher();
        (string hash, _) = hasher.Hash("p@ssw0rd!");

        hasher.Verify("p@ssw0rd!", "!!!not-base64!!!", hash).Should().BeFalse();
    }

    [Fact]
    public void Verify_returns_false_for_null_or_empty_inputs()
    {
        var hasher = new Pbkdf2PasswordHasher();

        hasher.Verify("", "salt", "hash").Should().BeFalse();
        hasher.Verify("password", "", "hash").Should().BeFalse();
        hasher.Verify("password", "salt", "").Should().BeFalse();
    }
}
