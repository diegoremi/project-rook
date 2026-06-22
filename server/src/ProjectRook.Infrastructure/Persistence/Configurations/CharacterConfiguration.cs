using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProjectRook.Domain.Characters;

namespace ProjectRook.Infrastructure.Persistence.Configurations;

public sealed class CharacterConfiguration : IEntityTypeConfiguration<Character>
{
    public void Configure(EntityTypeBuilder<Character> builder)
    {
        builder.ToTable("characters");
        builder.HasKey(c => c.Id);

        builder.Property(c => c.Id)
            .HasColumnName("id");

        builder.Property(c => c.AccountId)
            .HasColumnName("account_id")
            .IsRequired();

        builder.Property(c => c.Name)
            .HasColumnName("name")
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(c => c.MapId)
            .HasColumnName("map_id")
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(c => c.X)
            .HasColumnName("x")
            .IsRequired();

        builder.Property(c => c.Y)
            .HasColumnName("y")
            .IsRequired();

        builder.Property(c => c.Health)
            .HasColumnName("health")
            .IsRequired();

        builder.Property(c => c.MaxHealth)
            .HasColumnName("max_health")
            .IsRequired();

        builder.Property(c => c.Level)
            .HasColumnName("level")
            .IsRequired();

        builder.Property(c => c.Experience)
            .HasColumnName("experience")
            .IsRequired();

        builder.Property(c => c.EquipmentJson)
            .HasColumnName("equipment_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(c => c.BackpackJson)
            .HasColumnName("backpack_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(c => c.QuestsJson)
            .HasColumnName("quests_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(c => c.SkillsJson)
            .HasColumnName("skills_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(c => c.CreatedAt)
            .HasColumnName("created_at")
            .IsRequired();

        builder.Property(c => c.LastSavedAt)
            .HasColumnName("last_saved_at");

        builder.HasIndex(c => c.Name)
            .IsUnique()
            .HasDatabaseName("ux_characters_name");

        builder.HasIndex(c => c.AccountId)
            .HasDatabaseName("ix_characters_account_id");
    }
}
