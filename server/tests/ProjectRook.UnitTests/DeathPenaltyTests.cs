using FluentAssertions;
using ProjectRook.Game.Progression;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class DeathPenaltyTests
{
    [Fact]
    public void Level1_LosesNoExperience()
    {
        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 1, currentExperience: 0, creatureLevel: 1);

        result.PenaltyApplied.Should().BeFalse();
        result.XpLost.Should().Be(0);
        result.NewLevel.Should().Be(1);
        result.LevelDropped.Should().BeFalse();
    }

    [Fact]
    public void Level2_LosesNoExperience()
    {
        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 2, currentExperience: 0, creatureLevel: 1);

        result.PenaltyApplied.Should().BeFalse();
        result.LevelDropped.Should().BeFalse();
    }

    [Fact]
    public void Level3_LosesExpectedExperience_StaysAtLevel3()
    {
        int xp = 220;

        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 3, currentExperience: xp, creatureLevel: 1);

        result.PenaltyApplied.Should().BeTrue();
        result.XpLost.Should().Be(DeathPenalty.XpLossPerLevel * 3);
        result.NewLevel.Should().Be(3);
        result.LevelDropped.Should().BeFalse();
    }

    [Fact]
    public void Level3_WithLittleExperience_DropsToLevel2()
    {
        int xp = ExperienceTable.RequiredExperienceFor(2) + 2;

        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 3, currentExperience: xp, creatureLevel: 1);

        result.NewLevel.Should().Be(2);
        result.LevelDropped.Should().BeTrue();
    }

    [Fact]
    public void Level8_CannotDropBelowLevel2()
    {
        int xp = 10_000;

        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 8, currentExperience: xp, creatureLevel: 5);

        result.NewLevel.Should().BeGreaterThanOrEqualTo(2);
        result.PenaltyApplied.Should().BeTrue();
    }

    [Fact]
    public void PenaltyLoss_FlooredAtPreviousLevelThreshold()
    {
        int xp = ExperienceTable.RequiredExperienceFor(2) + 1;

        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 3, currentExperience: xp, creatureLevel: 1);

        result.XpRemaining.Should().Be(ExperienceTable.RequiredExperienceFor(2));
    }

    [Fact]
    public void PenaltySummary_DescribesLevelDrop()
    {
        int xp = ExperienceTable.RequiredExperienceFor(2) + 1;

        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 3, currentExperience: xp, creatureLevel: 1);

        result.Summary.Should().Contain("level 2");
    }

    [Fact]
    public void PenaltySummary_DescribesXpLoss()
    {
        int xp = ExperienceTable.RequiredExperienceFor(3) + 50;

        DeathPenaltyResult result = DeathPenalty.Apply(currentLevel: 4, currentExperience: xp, creatureLevel: 2);

        result.Summary.Should().Contain("experience");
    }
}
