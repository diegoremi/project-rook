using FluentAssertions;
using ProjectRook.Game.Skills;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class SkillProgressTableTests
{
    [Theory]
    [InlineData(0, 1)]
    [InlineData(49, 1)]
    [InlineData(50, 2)]
    [InlineData(149, 2)]
    [InlineData(150, 3)]
    [InlineData(299, 3)]
    [InlineData(300, 4)]
    [InlineData(599, 4)]
    [InlineData(600, 5)]
    [InlineData(999, 5)]
    [InlineData(1000, 6)]
    [InlineData(1499, 6)]
    [InlineData(1500, 7)]
    [InlineData(2199, 7)]
    [InlineData(2200, 8)]
    [InlineData(2999, 8)]
    [InlineData(3000, 9)]
    [InlineData(4499, 9)]
    [InlineData(4500, 10)]
    [InlineData(10_000, 10)]
    public void LevelForProgress_MapsToExpectedLevel(int progress, int expected)
    {
        SkillProgressTable.LevelForProgress(progress).Should().Be(expected);
    }

    [Fact]
    public void LevelForProgress_NegativeProgress_TreatedAsZero()
    {
        SkillProgressTable.LevelForProgress(-5).Should().Be(1);
    }
}
