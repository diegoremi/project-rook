using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain.Accounts;
using ProjectRook.Domain.Banks;
using ProjectRook.Domain.Characters;

namespace ProjectRook.Infrastructure.Persistence;

public sealed class RookDbContext : DbContext
{
    public RookDbContext(DbContextOptions<RookDbContext> options) : base(options)
    {
    }

    public DbSet<Account> Accounts => Set<Account>();

    public DbSet<AccountSession> AccountSessions => Set<AccountSession>();

    public DbSet<Character> Characters => Set<Character>();

    public DbSet<BankStorage> BankStorage => Set<BankStorage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(RookDbContext).Assembly);
    }
}
