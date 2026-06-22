using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProjectRook.Domain.Banks;

namespace ProjectRook.Infrastructure.Persistence.Configurations;

public sealed class BankStorageConfiguration : IEntityTypeConfiguration<BankStorage>
{
    public void Configure(EntityTypeBuilder<BankStorage> builder)
    {
        builder.ToTable("bank_storage");
        builder.HasKey(b => b.CharacterId);
        builder.Property(b => b.CharacterId).HasColumnName("character_id");
        builder.Property(b => b.SlotsJson).HasColumnName("slots_json").HasColumnType("jsonb").IsRequired();
        builder.Property(b => b.Capacity).HasColumnName("capacity");
        builder.Property(b => b.LastSavedAt).HasColumnName("last_saved_at");
    }
}
