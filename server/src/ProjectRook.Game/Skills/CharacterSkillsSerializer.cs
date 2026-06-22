using System.Text.Json;

namespace ProjectRook.Game.Skills;

public static class CharacterSkillsSerializer
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static string Serialize(CharacterSkills skills)
    {
        ArgumentNullException.ThrowIfNull(skills);

        var entries = skills.All.Select(p => new
        {
            skill = p.Skill.ToString(),
            progress = p.Progress,
            level = p.Level,
        }).ToArray();

        return JsonSerializer.Serialize(new { skills = entries }, JsonOptions);
    }

    public static CharacterSkills Deserialize(string? json)
    {
        var skills = new CharacterSkills();
        if (string.IsNullOrWhiteSpace(json))
        {
            return skills;
        }

        try
        {
            using JsonDocument doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("skills", out JsonElement skillsEl)
                || skillsEl.ValueKind != JsonValueKind.Array)
            {
                return skills;
            }

            foreach (JsonElement el in skillsEl.EnumerateArray())
            {
                string? typeName = el.TryGetProperty("skill", out JsonElement typeEl)
                    ? typeEl.GetString()
                    : null;
                if (string.IsNullOrWhiteSpace(typeName))
                {
                    continue;
                }

                if (!Enum.TryParse<SkillType>(typeName, ignoreCase: true, out SkillType skillType))
                {
                    continue;
                }

                int progressValue = el.TryGetProperty("progress", out JsonElement progEl) ? progEl.GetInt32() : 0;
                int levelValue = el.TryGetProperty("level", out JsonElement lvlEl) ? lvlEl.GetInt32() : 1;

                SkillProgress entry = skills.GetMutable(skillType);
                entry.Progress = Math.Max(0, progressValue);
                entry.Level = Math.Max(1, levelValue);
            }
        }
        catch (JsonException)
        {
            // Corrupted payload — start with default skills.
            return new CharacterSkills();
        }

        return skills;
    }
}
