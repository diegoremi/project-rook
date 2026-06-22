namespace ProjectRook.Game;

public static class CombatFormula
{
    public const int DamageVariance = 2;

    public static int CalculateDamage(int attackerAttack, int targetDefense, IRandom random)
    {
        int baseDamage = attackerAttack - targetDefense;
        int variance = random.Next(-DamageVariance, DamageVariance + 1);
        int damage = baseDamage + variance;
        return Math.Max(1, damage);
    }
}
