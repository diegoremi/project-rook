using FluentAssertions;
using ProjectRook.Game.Progression;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class ExperienceTableTests
{
    [Fact]
    public void MaxLevel_IsEight()
    {
        ExperienceTable.MaxLevel.Should().Be(8);
    }

    [Fact]
    public void RequiredExperienceFor_LevelOne_IsZero()
    {
        ExperienceTable.RequiredExperienceFor(1).Should().Be(0);
    }

    [Fact]
    public void RequiredExperienceFor_GrowsEachLevel()
    {
        int previous = 0;
        for (int level = 2; level <= ExperienceTable.MaxLevel; level++)
        {
            int required = ExperienceTable.RequiredExperienceFor(level);
            required.Should().BeGreaterThan(previous,
                $"level {level} should require more XP than level {level - 1}");
            previous = required;
        }
    }

    [Fact]
    public void RequiredExperienceFor_MaxLevel_IsCumulative()
    {
        int required = ExperienceTable.RequiredExperienceFor(ExperienceTable.MaxLevel);
        required.Should().BeGreaterThan(ExperienceTable.RequiredExperienceFor(ExperienceTable.MaxLevel - 1));
    }

    [Fact]
    public void LevelForTotalExperience_Zero_IsOne()
    {
        ExperienceTable.LevelForTotalExperience(0).Should().Be(1);
    }

    [Fact]
    public void LevelForTotalExperience_BelowFirstThreshold_IsOne()
    {
        ExperienceTable.LevelForTotalExperience(49).Should().Be(1);
    }

    [Fact]
    public void LevelForTotalExperience_AtFirstThreshold_IsTwo()
    {
        ExperienceTable.LevelForTotalExperience(50).Should().Be(2);
    }

    [Fact]
    public void LevelForTotalExperience_CapsAtMaxLevel()
    {
        ExperienceTable.LevelForTotalExperience(10_000).Should().Be(ExperienceTable.MaxLevel);
    }

    [Fact]
    public void MaxHealthFor_Level1_IsBase()
    {
        ExperienceTable.MaxHealthFor(1).Should().Be(ExperienceTable.BaseMaxHealth);
    }

    [Fact]
    public void MaxHealthFor_GrowsEachLevel()
    {
        int previous = ExperienceTable.MaxHealthFor(1);
        for (int level = 2; level <= ExperienceTable.MaxLevel; level++)
        {
            int hp = ExperienceTable.MaxHealthFor(level);
            hp.Should().BeGreaterThan(previous);
            previous = hp;
        }
    }

    [Fact]
    public void AttackFor_GrowsEachLevel()
    {
        int previous = ExperienceTable.AttackFor(1);
        for (int level = 2; level <= ExperienceTable.MaxLevel; level++)
        {
            int atk = ExperienceTable.AttackFor(level);
            atk.Should().BeGreaterThan(previous);
            previous = atk;
        }
    }

    [Fact]
    public void DefenseFor_GrowsEachLevel()
    {
        int previous = ExperienceTable.DefenseFor(1);
        for (int level = 2; level <= ExperienceTable.MaxLevel; level++)
        {
            int def = ExperienceTable.DefenseFor(level);
            def.Should().BeGreaterThan(previous);
            previous = def;
        }
    }

    [Fact]
    public void MaxCarryWeightFor_GrowsEachLevel()
    {
        int previous = ExperienceTable.MaxCarryWeightFor(1);
        for (int level = 2; level <= ExperienceTable.MaxLevel; level++)
        {
            int w = ExperienceTable.MaxCarryWeightFor(level);
            w.Should().BeGreaterThan(previous);
            previous = w;
        }
    }

    [Fact]
    public void ExperienceBetween_ReturnsDifference()
    {
        ExperienceTable.ExperienceBetween(2, 3).Should().Be(120);
    }
}
