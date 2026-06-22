using System.Text.Json;

namespace ProjectRook.Game.Banks;

public static class BankStorageSerializer
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static string Serialize(Container bank)
    {
        ArgumentNullException.ThrowIfNull(bank);

        var slots = new List<object?>();
        foreach (ItemStack? stack in bank.GetAllSlots())
        {
            if (stack is null)
            {
                slots.Add(null);
            }
            else
            {
                slots.Add(new { itemId = stack.ItemId, quantity = stack.Quantity });
            }
        }

        return JsonSerializer.Serialize(new
        {
            capacity = bank.Capacity,
            slots,
        }, JsonOptions);
    }

    public static Container Deserialize(string json, int capacity)
    {
        var bank = new Container(capacity);
        if (string.IsNullOrEmpty(json))
        {
            return bank;
        }

        using JsonDocument doc = JsonDocument.Parse(json);
        if (!doc.RootElement.TryGetProperty("slots", out JsonElement slotsEl)
            || slotsEl.ValueKind != JsonValueKind.Array)
        {
            return bank;
        }

        int index = 0;
        foreach (JsonElement slot in slotsEl.EnumerateArray())
        {
            if (index >= bank.Capacity)
            {
                break;
            }
            if (slot.ValueKind == JsonValueKind.Null)
            {
                index++;
                continue;
            }

            string? itemId = slot.TryGetProperty("itemId", out JsonElement idEl) ? idEl.GetString() : null;
            int quantity = slot.TryGetProperty("quantity", out JsonElement qtyEl) ? qtyEl.GetInt32() : 1;
            if (itemId is null)
            {
                index++;
                continue;
            }
            bank.SetSlotForRestore(index, new ItemStack(itemId, quantity));
            index++;
        }

        return bank;
    }
}
