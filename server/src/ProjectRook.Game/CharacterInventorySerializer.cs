using System.Text.Json;

namespace ProjectRook.Game;

public static class CharacterInventorySerializer
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static CharacterInventorySnapshot Capture(Inventory inventory)
    {
        var snapshot = new CharacterInventorySnapshot
        {
            BackpackItemId = inventory.Backpack.ContainerItemId,
            BackpackCapacity = inventory.Backpack.Capacity,
        };

        foreach (EquipmentSlot slot in Enum.GetValues<EquipmentSlot>())
        {
            ItemStack? stack = inventory.GetEquipment(slot);
            snapshot.Equipment[slot.ToString()] = stack is null
                ? null
                : new ItemStackSnapshot { ItemId = stack.ItemId, Quantity = stack.Quantity };
        }

        var slots = inventory.Backpack.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            ItemStack? stack = slots[i];
            snapshot.Backpack.Add(stack is null
                ? null
                : new ItemStackSnapshot { ItemId = stack.ItemId, Quantity = stack.Quantity });
        }

        return snapshot;
    }

    public static void Restore(Inventory inventory, CharacterInventorySnapshot snapshot)
    {
        if (snapshot.Equipment is null)
        {
            throw new ArgumentException("Snapshot equipment cannot be null.", nameof(snapshot));
        }

        if (snapshot.Backpack is null)
        {
            throw new ArgumentException("Snapshot backpack cannot be null.", nameof(snapshot));
        }

        foreach (EquipmentSlot slot in Enum.GetValues<EquipmentSlot>())
        {
            if (snapshot.Equipment.TryGetValue(slot.ToString(), out ItemStackSnapshot? stackSnapshot)
                && stackSnapshot is not null)
            {
                var stack = new ItemStack(stackSnapshot.ItemId, stackSnapshot.Quantity);
                if (slot == EquipmentSlot.Backpack)
                {
                    inventory.EquipBackpack(stack);
                }
                else
                {
                    inventory.EquipFromSnapshot(slot, stack);
                }
            }
        }

        inventory.RestoreBackpack(snapshot.BackpackItemId, snapshot.BackpackCapacity, snapshot.Backpack);
    }

    public static (string EquipmentJson, string BackpackJson) Serialize(CharacterInventorySnapshot snapshot)
    {
        var equipment = new Dictionary<string, object?>();
        foreach (KeyValuePair<string, ItemStackSnapshot?> kvp in snapshot.Equipment)
        {
            if (kvp.Value is null)
            {
                equipment[kvp.Key] = null;
            }
            else
            {
                equipment[kvp.Key] = new { itemId = kvp.Value.ItemId, quantity = kvp.Value.Quantity };
            }
        }

        string equipmentJson = JsonSerializer.Serialize(new
        {
            equipment,
            backpackItemId = snapshot.BackpackItemId,
        }, JsonOptions);

        var slots = new List<object?>();
        foreach (ItemStackSnapshot? slot in snapshot.Backpack)
        {
            if (slot is null)
            {
                slots.Add(null);
            }
            else
            {
                slots.Add(new { itemId = slot.ItemId, quantity = slot.Quantity });
            }
        }

        string backpackJson = JsonSerializer.Serialize(new
        {
            capacity = snapshot.BackpackCapacity,
            slots,
        }, JsonOptions);

        return (equipmentJson, backpackJson);
    }

    public static CharacterInventorySnapshot Deserialize(string equipmentJson, string backpackJson)
    {
        var snapshot = new CharacterInventorySnapshot();

        if (!string.IsNullOrEmpty(equipmentJson))
        {
            using JsonDocument doc = JsonDocument.Parse(equipmentJson);
            if (doc.RootElement.TryGetProperty("equipment", out JsonElement eq))
            {
                foreach (JsonProperty prop in eq.EnumerateObject())
                {
                    if (prop.Value.ValueKind == JsonValueKind.Null)
                    {
                        snapshot.Equipment[prop.Name] = null;
                        continue;
                    }

                    string? itemId = prop.Value.TryGetProperty("itemId", out JsonElement idEl) ? idEl.GetString() : null;
                    int quantity = prop.Value.TryGetProperty("quantity", out JsonElement qtyEl) ? qtyEl.GetInt32() : 1;
                    if (itemId is null)
                    {
                        snapshot.Equipment[prop.Name] = null;
                        continue;
                    }
                    snapshot.Equipment[prop.Name] = new ItemStackSnapshot { ItemId = itemId, Quantity = quantity };
                }
            }

            if (doc.RootElement.TryGetProperty("backpackItemId", out JsonElement bpEl)
                && bpEl.ValueKind == JsonValueKind.String)
            {
                snapshot.BackpackItemId = bpEl.GetString();
            }
        }

        if (!string.IsNullOrEmpty(backpackJson))
        {
            using JsonDocument doc = JsonDocument.Parse(backpackJson);
            if (doc.RootElement.TryGetProperty("capacity", out JsonElement capEl))
            {
                snapshot.BackpackCapacity = capEl.GetInt32();
            }

            if (doc.RootElement.TryGetProperty("slots", out JsonElement slotsEl)
                && slotsEl.ValueKind == JsonValueKind.Array)
            {
                foreach (JsonElement slot in slotsEl.EnumerateArray())
                {
                    if (slot.ValueKind == JsonValueKind.Null)
                    {
                        snapshot.Backpack.Add(null);
                    }
                    else
                    {
                        string? itemId = slot.TryGetProperty("itemId", out JsonElement idEl) ? idEl.GetString() : null;
                        int quantity = slot.TryGetProperty("quantity", out JsonElement qtyEl) ? qtyEl.GetInt32() : 1;
                        snapshot.Backpack.Add(itemId is null
                            ? null
                            : new ItemStackSnapshot { ItemId = itemId, Quantity = quantity });
                    }
                }
            }
        }

        return snapshot;
    }

    public static CharacterInventorySnapshot CreateStartingSnapshot(string backpackItemId, int capacity)
    {
        var snapshot = new CharacterInventorySnapshot
        {
            BackpackItemId = backpackItemId,
            BackpackCapacity = capacity,
        };

        snapshot.Equipment[EquipmentSlot.Backpack.ToString()] = new ItemStackSnapshot
        {
            ItemId = backpackItemId,
            Quantity = 1,
        };

        for (int i = 0; i < capacity; i++)
        {
            snapshot.Backpack.Add(null);
        }

        return snapshot;
    }
}
