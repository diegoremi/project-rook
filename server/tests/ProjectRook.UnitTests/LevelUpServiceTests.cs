using FluentAssertions;
using ProjectRook.Game;
using ProjectRook.Game.Progression;
using ProjectRook.Game.Skills;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class LevelUpServiceTests
{
    [Fact]
    public void LevelUpFrom1To2_RaisesMaxHealth()
    {
        LevelUpResult result = LevelUpService.Apply(newLevel: 2, currentLevel: 1, currentHealth: 50, currentMaxHealth: 100);

        result.Changed.Should().BeTrue();
        result.NewLevel.Should().Be(2);
        result.MaxHealth.Should().Be(ExperienceTable.MaxHealthFor(2));
        result.Health.Should().BeGreaterThanOrEqualTo(50);
    }

    [Fact]
    public void LevelUp_RestoresAtLeastFractionOfNewMax()
    {
        LevelUpResult result = LevelUpService.Apply(newLevel: 3, currentLevel: 1, currentHealth: 10, currentMaxHealth: 100);

        int minRestored = ExperienceTable.MaxHealthFor(3) / ExperienceTable.LevelUpHealthRestoredFraction;
        result.Health.Should().BeGreaterThanOrEqualTo(minRestored);
    }

    [Fact]
    public void LevelUp_HealthCannotExceedNewMax()
    {
        LevelUpResult result = LevelUpService.Apply(newLevel: 2, currentLevel: 1, currentHealth: 200, currentMaxHealth: 100);

        result.Health.Should().BeLessThanOrEqualTo(result.MaxHealth);
    }

    [Fact]
    public void LevelUp_ClampsToMaxLevel()
    {
        LevelUpResult result = LevelUpService.Apply(newLevel: 999, currentLevel: 1, currentHealth: 50, currentMaxHealth: 100);

        result.NewLevel.Should().Be(ExperienceTable.MaxLevel);
    }

    [Fact]
    public void SameLevel_NoLevelUp_StillRecalculates()
    {
        LevelUpResult result = LevelUpService.Apply(newLevel: 2, currentLevel: 2, currentHealth: 50, currentMaxHealth: 115);

        result.NewLevel.Should().Be(2);
        result.MaxHealth.Should().Be(ExperienceTable.MaxHealthFor(2));
    }

    [Fact]
    public void LevelUp_UpdatesCarryWeight()
    {
        LevelUpResult result = LevelUpService.Apply(newLevel: 4, currentLevel: 1, currentHealth: 100, currentMaxHealth: 100);

        result.MaxCarryWeight.Should().Be(ExperienceTable.MaxCarryWeightFor(4));
    }
}
