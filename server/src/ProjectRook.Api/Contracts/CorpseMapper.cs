using ProjectRook.Game;

namespace ProjectRook.Api.Contracts;

public static class CorpseMapper
{
    public static CorpseCreatedEvent Created(Corpse corpse, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        return new CorpseCreatedEvent(
            corpse.Id, corpse.Position.X, corpse.Position.Y, corpse.CreatureName, Items(corpse, definitions));
    }

    public static CorpseItemInfo[] Items(Corpse corpse, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        var slots = corpse.Items.GetAllSlots();
        var items = new List<CorpseItemInfo>();
        for (int i = 0; i < slots.Count; i++)
        {
            if (slots[i] is ItemStack stack)
            {
                string name = definitions.TryGetValue(stack.ItemId, out ItemDefinition? def)
                    ? def.Name : stack.ItemId;
                items.Add(new CorpseItemInfo(stack.ItemId, name, stack.Quantity, i));
            }
        }
        return items.ToArray();
    }
}
