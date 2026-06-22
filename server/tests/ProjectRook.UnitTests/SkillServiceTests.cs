using FluentAssertions;
using ProjectRook.Game.Skills;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class SkillServiceTests
{
    [Fact]
    public void ApplyProgress_AddsPointsAndKeepsLevel()
    {
        var skills = new CharacterSkills();

        SkillProgressDelta delta = SkillService.ApplyProgress(skills, SkillType.Sword, 10);

        delta.Changed.Should().BeTrue();
        delta.Progress.Should().Be(10);
        delta.Level.Should().Be(1);
        delta.LevelsGained.Should().Be(0);
        skills.Get(SkillType.Sword).Progress.Should().Be(10);
    }

    [Fact]
    public void ApplyProgress_CrossingThreshold_AdvancesLevel()
    {
        var skills = new CharacterSkills();

        SkillProgressDelta first = SkillService.ApplyProgress(skills, SkillType.Sword, 49);
        first.Level.Should().Be(1);
        SkillProgressDelta second = SkillService.ApplyProgress(skills, SkillType.Sword, 1);
        second.Changed.Should().BeTrue();
        second.Level.Should().Be(2);
        second.LevelsGained.Should().Be(1);
    }

    [Fact]
    public void ApplyProgress_OnlyAdvancesTheTargetedSkill()
    {
        var skills = new CharacterSkills();

        SkillService.ApplyProgress(skills, SkillType.Sword, 5);

        skills.Get(SkillType.Axe).Progress.Should().Be(0);
        skills.Get(SkillType.Shielding).Progress.Should().Be(0);
    }

    [Fact]
    public void ApplyProgress_NegativePoints_TreatedAsZero()
    {
        var skills = new CharacterSkills();
        SkillService.ApplyProgress(skills, SkillType.Sword, 5);

        SkillProgressDelta delta = SkillService.ApplyProgress(skills, SkillType.Sword, -3);

        delta.Changed.Should().BeFalse();
        delta.Progress.Should().Be(5);
    }

    [Fact]
    public void Snapshot_ReturnsAllFiveSkills()
    {
        var skills = new CharacterSkills();
        SkillService.ApplyProgress(skills, SkillType.Sword, 5);

        IReadOnlyList<SkillInfo> snapshot = SkillService.Snapshot(skills);

        snapshot.Should().HaveCount(5);
        snapshot.Should().Contain(s => s.SkillType == "Sword" && s.Progress == 5);
    }

    [Fact]
    public void CharacterSkills_Get_ReturnsZeroProgressForUnknownSkill()
    {
        var skills = new CharacterSkills();
        SkillProgress p = skills.Get(SkillType.Sword);
        p.Progress.Should().Be(0);
        p.Level.Should().Be(1);
    }
}
