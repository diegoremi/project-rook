using ProjectRook.Game.Skills;

namespace ProjectRook.Game;

public sealed record ItemDefinition(
    string Id,
    string Name,
    string Description,
    ItemCategory Category,
    int Weight,
    bool Stackable,
    int MaxStack,
    int BuyValue,
    int SellValue,
    EquipmentSlot? EquipmentSlot,
    int Attack,
    int Defense,
    int Armor,
    int ContainerCapacity,
    SkillType? WeaponSkill = null)
{
    public bool IsContainer => Category == ItemCategory.Container && ContainerCapacity > 0;

    public bool IsDroppable =>
        !IsContainer
        && Category != ItemCategory.QuestItem
        && (Stackable || EquipmentSlot is not null);

    public bool CanEquipToSlot(EquipmentSlot slot)
    {
        return EquipmentSlot == slot;
    }
}
