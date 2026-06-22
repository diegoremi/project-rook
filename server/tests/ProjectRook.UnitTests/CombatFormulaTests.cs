using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class CombatFormulaTests
{
    [Fact]
    public void CalculateDamage_AlwaysAtLeastOne()
    {
        var random = new FakeRandom(-2, -1, 0, 1, 2);

        for (int i = 0; i < 5; i++)
        {
            int damage = CombatFormula.CalculateDamage(attackerAttack: 1, targetDefense: 100, random);
            damage.Should().BeGreaterThanOrEqualTo(1);
        }
    }

    [Fact]
    public void CalculateDamage_UsesAttackMinusDefenseAsBase()
    {
        var random = new FakeRandom(0);
        int damage = CombatFormula.CalculateDamage(attackerAttack: 20, targetDefense: 5, random);
        damage.Should().Be(15);
    }

    [Fact]
    public void CalculateDamage_AppliesPositiveVariance()
    {
        var random = new FakeRandom(2);
        int damage = CombatFormula.CalculateDamage(attackerAttack: 20, targetDefense: 5, random);
        damage.Should().Be(17);
    }

    [Fact]
    public void CalculateDamage_AppliesNegativeVariance()
    {
        var random = new FakeRandom(-2);
        int damage = CombatFormula.CalculateDamage(attackerAttack: 20, targetDefense: 5, random);
        damage.Should().Be(13);
    }

    [Fact]
    public void CalculateDamage_MaxVarianceIsTwo()
    {
        var random = new FakeRandom(2);
        int damage = CombatFormula.CalculateDamage(attackerAttack: 100, targetDefense: 0, random);
        damage.Should().Be(102);
    }

    [Fact]
    public void CalculateDamage_MinVarianceIsNegativeTwo()
    {
        var random = new FakeRandom(-2);
        int damage = CombatFormula.CalculateDamage(attackerAttack: 100, targetDefense: 0, random);
        damage.Should().Be(98);
    }

    [Fact]
    public void CalculateDamage_ZeroAttackStillDoesOneDamage()
    {
        var random = new FakeRandom(0);
        int damage = CombatFormula.CalculateDamage(attackerAttack: 0, targetDefense: 0, random);
        damage.Should().Be(1);
    }
}
