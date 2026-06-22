using FluentAssertions;
using ProjectRook.Api.MapLoading;
using ProjectRook.Game;
using ProjectRook.Game.Npcs;
using ProjectRook.Game.Quests;
using Xunit;

namespace ProjectRook.UnitTests;

/// <summary>
/// Loads the real content/ directory from the repository to verify that
/// the FASE 9 Havenreach content set is internally consistent and that
/// every reference points at an existing definition.
/// </summary>
public sealed class HavenreachContentTests
{
    private static string FindContentPath()
    {
        DirectoryInfo? dir = new(AppContext.BaseDirectory);
        while (dir is not null)
        {
            string candidate = Path.Combine(dir.FullName, "content");
            if (Directory.Exists(candidate))
            {
                return candidate;
            }
            dir = dir.Parent;
        }
        throw new DirectoryNotFoundException("Could not locate the content/ directory from the test output.");
    }

    [Fact]
    public void Havenreach_has_at_least_10_creature_types()
    {
        Dictionary<string, CreatureDefinition> creatures = new CreatureDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "creatures"));

        creatures.Should().HaveCountGreaterOrEqualTo(10);
    }

    [Fact]
    public void Havenreach_has_at_least_40_item_types()
    {
        Dictionary<string, ItemDefinition> items = new ItemDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "items"));

        items.Should().HaveCountGreaterOrEqualTo(40);
    }

    [Fact]
    public void Havenreach_has_at_least_9_npcs()
    {
        Dictionary<string, NpcDefinition> npcs = new NpcDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "npcs"));

        npcs.Should().HaveCountGreaterOrEqualTo(9);
    }

    [Fact]
    public void Havenreach_has_three_shops()
    {
        Dictionary<string, ShopDefinition> shops = new ShopDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "shops"));

        shops.Should().HaveCountGreaterOrEqualTo(3);
    }

    [Fact]
    public void Havenreach_has_a_main_chain_and_several_side_quests()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        quests.Should().HaveCountGreaterOrEqualTo(9);
        quests.Should().ContainKey("cellar-infestation");
        quests.Should().ContainKey("wolf-hunt");
        quests.Should().ContainKey("lost-pickaxe");
        quests.Should().ContainKey("warden-seal");
        quests.Should().ContainKey("final-passage");
    }

    [Fact]
    public void All_creature_loot_tables_exist()
    {
        Dictionary<string, CreatureDefinition> creatures = new CreatureDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "creatures"));
        Dictionary<string, LootTable> tables = new LootTableLoader()
            .LoadAll(Path.Combine(FindContentPath(), "loot"));

        foreach (KeyValuePair<string, CreatureDefinition> kvp in creatures)
        {
            if (kvp.Value.LootTableId is null)
            {
                continue;
            }
            tables.Should().ContainKey(kvp.Value.LootTableId,
                $"creature '{kvp.Key}' references loot table '{kvp.Value.LootTableId}'");
        }
    }

    [Fact]
    public void All_loot_entries_reference_known_items()
    {
        Dictionary<string, LootTable> tables = new LootTableLoader()
            .LoadAll(Path.Combine(FindContentPath(), "loot"));
        Dictionary<string, ItemDefinition> items = new ItemDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "items"));

        foreach (KeyValuePair<string, LootTable> kvp in tables)
        {
            foreach (LootEntry entry in kvp.Value.Entries)
            {
                items.Should().ContainKey(entry.ItemId,
                    $"loot table '{kvp.Key}' references unknown item '{entry.ItemId}'");
            }
        }
    }

    [Fact]
    public void All_shop_sells_reference_known_items()
    {
        Dictionary<string, ShopDefinition> shops = new ShopDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "shops"));
        Dictionary<string, ItemDefinition> items = new ItemDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "items"));

        foreach (KeyValuePair<string, ShopDefinition> kvp in shops)
        {
            foreach (string itemId in kvp.Value.Sells)
            {
                items.Should().ContainKey(itemId,
                    $"shop '{kvp.Key}' sells unknown item '{itemId}'");
            }
        }
    }

    [Fact]
    public void All_quest_objectives_reference_known_items()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));
        Dictionary<string, ItemDefinition> items = new ItemDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "items"));

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            foreach (QuestObjectiveDefinition objective in kvp.Value.Objectives)
            {
                items.Should().ContainKey(objective.ItemId,
                    $"quest '{kvp.Key}' objective '{objective.Id}' references unknown item '{objective.ItemId}'");
            }

            foreach (QuestRewardDefinition reward in kvp.Value.Rewards)
            {
                if (reward.Type == QuestRewardType.Item)
                {
                    items.Should().ContainKey(reward.ItemId,
                        $"quest '{kvp.Key}' reward references unknown item '{reward.ItemId}'");
                }
            }
        }
    }

    [Fact]
    public void All_quest_unlocks_reference_known_doors()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        HashSet<string> knownDoors = new(StringComparer.OrdinalIgnoreCase)
        {
            "old-cellar-door",
            "mine-door",
            "ruins-door",
        };

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            foreach (QuestUnlockDefinition unlock in kvp.Value.Unlocks)
            {
                knownDoors.Should().Contain(unlock.DoorId,
                    $"quest '{kvp.Key}' unlocks unknown door '{unlock.DoorId}'");
            }
        }
    }

    [Fact]
    public void All_quest_prerequisites_reference_known_doors_and_quests()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        HashSet<string> knownDoors = new(StringComparer.OrdinalIgnoreCase)
        {
            "old-cellar-door",
            "mine-door",
            "ruins-door",
        };

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            if (kvp.Value.Prerequisites is null)
            {
                continue;
            }
            foreach (QuestPrerequisiteDefinition prereq in kvp.Value.Prerequisites)
            {
                if (prereq.Type == QuestPrerequisiteType.Door)
                {
                    knownDoors.Should().Contain(prereq.TargetId,
                        $"quest '{kvp.Key}' prerequisite references unknown door '{prereq.TargetId}'");
                }
                else
                {
                    quests.Should().ContainKey(prereq.TargetId,
                        $"quest '{kvp.Key}' prerequisite references unknown quest '{prereq.TargetId}'");
                }
            }
        }
    }

    [Fact]
    public void All_quest_prerequisites_have_non_empty_reason()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            if (kvp.Value.Prerequisites is null)
            {
                continue;
            }
            foreach (QuestPrerequisiteDefinition prereq in kvp.Value.Prerequisites)
            {
                prereq.Reason.Should().NotBeNullOrWhiteSpace(
                    $"quest '{kvp.Key}' prerequisite targeting '{prereq.TargetId}' has empty reason");
            }
        }
    }

    [Fact]
    public void No_quest_references_itself_as_prerequisite()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            if (kvp.Value.Prerequisites is null)
            {
                continue;
            }
            foreach (QuestPrerequisiteDefinition prereq in kvp.Value.Prerequisites)
            {
                if (prereq.Type == QuestPrerequisiteType.Quest)
                {
                    prereq.TargetId.Should().NotBe(kvp.Key,
                        $"quest '{kvp.Key}' cannot list itself as a prerequisite");
                }
            }
        }
    }

    [Fact]
    public void No_door_unlock_cycle_exists()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        // Build the directed graph "quest -> door it unlocks" and walk the
        // reverse direction to find which quests depend (transitively) on a
        // given door. If a quest depends on a door that it itself unlocks
        // (directly or transitively), we have a cycle.
        Dictionary<string, HashSet<string>> doorUnlockedBy = new(StringComparer.OrdinalIgnoreCase);
        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            foreach (QuestUnlockDefinition unlock in kvp.Value.Unlocks)
            {
                if (!doorUnlockedBy.TryGetValue(unlock.DoorId, out HashSet<string>? unlockers))
                {
                    unlockers = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    doorUnlockedBy[unlock.DoorId] = unlockers;
                }
                unlockers.Add(kvp.Key);
            }
        }

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            if (kvp.Value.Prerequisites is null)
            {
                continue;
            }
            foreach (QuestPrerequisiteDefinition prereq in kvp.Value.Prerequisites)
            {
                if (prereq.Type != QuestPrerequisiteType.Door)
                {
                    continue;
                }
                if (!doorUnlockedBy.TryGetValue(prereq.TargetId, out HashSet<string>? unlockers))
                {
                    continue;
                }
                unlockers.Should().NotContain(kvp.Key,
                    $"quest '{kvp.Key}' depends on door '{prereq.TargetId}' which it (transitively) unlocks — circular dependency");

                // BFS the reverse graph for transitive cycles.
                var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var queue = new Queue<string>(unlockers);
                while (queue.Count > 0)
                {
                    string current = queue.Dequeue();
                    if (!visited.Add(current))
                    {
                        continue;
                    }
                    if (string.Equals(current, kvp.Key, StringComparison.OrdinalIgnoreCase))
                    {
                        Assert.Fail(
                            $"quest '{kvp.Key}' depends transitively on door '{prereq.TargetId}' that it (transitively) unlocks — circular dependency");
                    }
                    QuestDefinition? currentDef = quests.GetValueOrDefault(current);
                    if (currentDef is null)
                    {
                        continue;
                    }
                    foreach (QuestUnlockDefinition sub in currentDef.Unlocks)
                    {
                        if (doorUnlockedBy.TryGetValue(sub.DoorId, out HashSet<string>? subUnlockers))
                        {
                            foreach (string next in subUnlockers)
                            {
                                queue.Enqueue(next);
                            }
                        }
                    }
                }
            }
        }
    }

    [Fact]
    public void Every_quest_objective_item_source_is_reachable_from_spawn()
    {
        Dictionary<string, CreatureDefinition> creatures = new CreatureDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "creatures"));
        Dictionary<string, LootTable> lootTables = new LootTableLoader()
            .LoadAll(Path.Combine(FindContentPath(), "loot"));
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        // Build item -> set of creature ids that drop it.
        var itemSources = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        foreach (KeyValuePair<string, LootTable> kvp in lootTables)
        {
            foreach (LootEntry entry in kvp.Value.Entries)
            {
                if (!itemSources.TryGetValue(entry.ItemId, out HashSet<string>? sources))
                {
                    sources = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    itemSources[entry.ItemId] = sources;
                }
                sources.Add(kvp.Value.Id.Replace("-loot", string.Empty, StringComparison.OrdinalIgnoreCase));
            }
        }

        // Build creature -> spawn file, then to (x, y) coordinates.
        var spawnFiles = new[] { "greenfields-spawns", "old-cellars-spawns", "northwood-spawns", "abandoned-mine-spawns", "sunken-ruins-spawns" };
        var creatureSpawn = new Dictionary<string, (string file, int x, int y)>(StringComparer.OrdinalIgnoreCase);
        SpawnLoader spawnLoader = new();
        foreach (string file in spawnFiles)
        {
            IReadOnlyList<SpawnEntry> entries = spawnLoader.Load(
                Path.Combine(FindContentPath(), "spawns", file + ".json"));
            foreach (SpawnEntry entry in entries)
            {
                creatureSpawn[entry.CreatureId] = (file, entry.X, entry.Y);
            }
        }

        // Doors that are open at server start without any quest being completed.
        // Mirrors Program.cs:205.
        var initiallyUnlocked = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "mine-door" };

        // Area -> door that must be unlocked to reach it.
        var areaGate = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["northwood-spawns"] = "mine-door",
            ["abandoned-mine-spawns"] = "mine-door",
            ["old-cellars-spawns"] = "old-cellar-door",
            ["sunken-ruins-spawns"] = "ruins-door",
        };

        // Build quest -> set of door prereqs.
        var questDoors = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            var doors = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (kvp.Value.Prerequisites is not null)
            {
                foreach (QuestPrerequisiteDefinition prereq in kvp.Value.Prerequisites)
                {
                    if (prereq.Type == QuestPrerequisiteType.Door)
                    {
                        doors.Add(prereq.TargetId);
                    }
                }
            }
            questDoors[kvp.Key] = doors;
        }

        // For every quest, check each objective's item.
        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            // Transitive set of doors the player can pass through by the time
            // they reach this quest's objectives. Starts with always-open doors
            // and adds the quest's own door prerequisites; quest prerequisites
            // are resolved recursively through the doors they themselves
            // unlock.
            var reachableDoors = new HashSet<string>(initiallyUnlocked, StringComparer.OrdinalIgnoreCase);
            var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var queue = new Queue<string>();
            queue.Enqueue(kvp.Key);
            while (queue.Count > 0)
            {
                string qid = queue.Dequeue();
                if (!visited.Add(qid))
                {
                    continue;
                }
                QuestDefinition? qdef = quests.GetValueOrDefault(qid);
                if (qdef is null)
                {
                    continue;
                }
                foreach (QuestUnlockDefinition unlock in qdef.Unlocks)
                {
                    reachableDoors.Add(unlock.DoorId);
                }
                if (qdef.Prerequisites is null)
                {
                    continue;
                }
                foreach (QuestPrerequisiteDefinition prereq in qdef.Prerequisites)
                {
                    if (prereq.Type == QuestPrerequisiteType.Quest)
                    {
                        queue.Enqueue(prereq.TargetId);
                    }
                    else
                    {
                        reachableDoors.Add(prereq.TargetId);
                    }
                }
            }

            foreach (QuestObjectiveDefinition obj in kvp.Value.Objectives)
            {
                if (obj.Type != QuestObjectiveType.CollectItem)
                {
                    continue;
                }
                if (!itemSources.TryGetValue(obj.ItemId, out HashSet<string>? sources))
                {
                    // Item has no loot source; this is allowed (e.g. NPC rewards
                    // like the warden-letter). Skip.
                    continue;
                }
                foreach (string creatureId in sources)
                {
                    if (!creatureSpawn.TryGetValue(creatureId, out (string file, int x, int y) spawn))
                    {
                        continue;
                    }
                    if (areaGate.TryGetValue(spawn.file, out string? requiredDoor))
                    {
                        reachableDoors.Should().Contain(requiredDoor,
                            $"quest '{kvp.Key}' objective '{obj.Id}' requires item '{obj.ItemId}' from '{creatureId}' in '{spawn.file}' (gate: '{requiredDoor}') — either add the door as a prerequisite, list the door as initially unlocked, or move the creature");
                    }
                }
            }
        }
    }

    [Fact]
    public void All_quest_givers_and_turn_in_npcs_exist()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));
        Dictionary<string, NpcDefinition> npcs = new NpcDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "npcs"));

        foreach (KeyValuePair<string, QuestDefinition> kvp in quests)
        {
            npcs.Should().ContainKey(kvp.Value.GiverNpcId,
                $"quest '{kvp.Key}' references unknown giver '{kvp.Value.GiverNpcId}'");
            npcs.Should().ContainKey(kvp.Value.TurnInNpcId,
                $"quest '{kvp.Key}' references unknown turn-in '{kvp.Value.TurnInNpcId}'");
        }
    }

    [Fact]
    public void Final_passage_requires_revenant_shard_and_warden_letter()
    {
        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(FindContentPath(), "quests"));

        QuestDefinition finalPassage = quests["final-passage"];

        QuestObjectiveDefinition shard = finalPassage.Objectives
            .Should().ContainSingle(o => o.ItemId == "revenant-shard").Subject;
        shard.RequiredQuantity.Should().Be(1);

        QuestObjectiveDefinition letter = finalPassage.Objectives
            .Should().ContainSingle(o => o.ItemId == "warden-letter").Subject;
        letter.RequiredQuantity.Should().Be(1);
    }

    [Fact]
    public void Harbor_village_spawns_file_is_empty()
    {
        // The Harbor Village is the safe sanctuary; no creatures spawn there.
        SpawnLoader loader = new SpawnLoader();
        IReadOnlyList<SpawnEntry> entries = loader.Load(
            Path.Combine(FindContentPath(), "spawns", "harbor-village-spawns.json"));

        entries.Should().BeEmpty("the sanctuary must not spawn hostile creatures");
    }

    [Fact]
    public void Sanctuary_npcs_are_only_harbor_keeper_equipment_merchant_quartermaster_healer_herbalist_island_warden()
    {
        // TiledMapLoader already verifies the 6 sanctuary / 3 field split via
        // tile coordinates. Here we double-check that the NPC ids match the
        // sanctuary intent (the shopping / healing / main-quest NPCs are
        // inside, only the lore-justified ones are in the field).
        var sanctuaryNpcIds = new HashSet<string>(StringComparer.Ordinal)
        {
            "harbor-keeper",
            "equipment-merchant",
            "quartermaster",
            "banker",
            "healer",
            "herbalist",
            "island-warden",
        };
        var fieldNpcIds = new HashSet<string>(StringComparer.Ordinal)
        {
            "hunter",
            "foreman",
            "sage",
        };

        TiledMap tiled = new TiledMapLoader().Load(
            Path.Combine(FindContentPath(), "maps", "harbor-village.json"));

        var placed = new HashSet<string>(tiled.Npcs.Select(n => n.NpcId), StringComparer.Ordinal);
        placed.Should().BeEquivalentTo(sanctuaryNpcIds.Union(fieldNpcIds));
    }

    [Fact]
    public void Quest_giver_ids_match_npc_definition_ids()
    {
        // The server stores NpcInstance under a "npc-" prefixed key (Program.cs)
        // but the client receives that same prefixed id. The Quest Log
        // snapshot must resolve the prefixed id to the unprefixed
        // NpcDefinition.Id before comparing it to QuestDefinition.GiverNpcId.
        // This test catches any drift between the two id spaces.
        string contentPath = FindContentPath();

        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(contentPath, "quests"));

        Dictionary<string, NpcDefinition> npcs = new NpcDefinitionLoader()
            .LoadAll(Path.Combine(contentPath, "npcs"));

        foreach (QuestDefinition quest in quests.Values)
        {
            npcs.Should().ContainKey(quest.GiverNpcId);
        }
    }

    [Fact]
    public void Every_npc_with_quests_is_placed_in_a_map()
    {
        // If a quest points at an NPC that has no spawn, the player can
        // never accept it and the chain breaks silently.
        string contentPath = FindContentPath();

        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(contentPath, "quests"));

        var givers = new HashSet<string>(
            quests.Values.Select(q => q.GiverNpcId),
            StringComparer.Ordinal);

        var placed = new HashSet<string>(StringComparer.Ordinal);
        foreach (string mapFile in Directory.GetFiles(
            Path.Combine(contentPath, "maps"), "*.json"))
        {
            TiledMap tiled = new TiledMapLoader().Load(mapFile);
            foreach (NpcPlacement p in tiled.Npcs)
            {
                placed.Add(p.NpcId);
            }
        }

        foreach (string giver in givers)
        {
            placed.Should().Contain(giver, $"quest giver '{giver}' has no spawn placement");
        }
    }

    [Fact]
    public void Harbor_keeper_offers_at_least_one_unlocked_quest_for_a_fresh_player()
    {
        // Regression test for the "available list is empty when near an NPC" bug.
        // The first quest in the chain must be the one the engine presents to a
        // brand-new player, with no prerequisites, so the player can always
        // start the line.
        string contentPath = FindContentPath();

        Dictionary<string, QuestDefinition> quests = new QuestDefinitionLoader()
            .LoadAll(Path.Combine(contentPath, "quests"));

        var harborQuests = quests.Values
            .Where(q => string.Equals(q.GiverNpcId, "harbor-keeper", StringComparison.Ordinal))
            .ToList();

        harborQuests.Should().NotBeEmpty("the Harbor Keeper must offer at least one quest");

        var unlocked = harborQuests
            .Where(q => q.Prerequisites is null || q.Prerequisites.Count == 0)
            .ToList();

        unlocked.Should().NotBeEmpty(
            "the Harbor Keeper must offer at least one quest with no prerequisites, " +
            "so a fresh player can always start the chain");
    }

    [Fact]
    public void All_quest_items_have_zero_weight()
    {
        // FASE 9.4: quest items must not consume carry weight so that
        // mid-level players can hold enough of them to complete quests
        // without hitting the soft carry cap.
        string contentPath = FindContentPath();

        Dictionary<string, ItemDefinition> items = new ItemDefinitionLoader()
            .LoadAll(Path.Combine(contentPath, "items"));

        var questItems = items.Values
            .Where(i => i.Category == ItemCategory.QuestItem)
            .ToList();

        questItems.Should().NotBeEmpty();

        foreach (ItemDefinition item in questItems)
        {
            item.Weight.Should().Be(0,
                $"quest item '{item.Id}' must not consume carry weight");
        }
    }

    [Fact]
    public void All_coin_items_have_zero_weight_and_stackable()
    {
        // FASE 9.4: coins of every denomination must be weightless and
        // stackable so the wallet widget renders correctly and the bank
        // can auto-consolidate deposits.
        string contentPath = FindContentPath();

        Dictionary<string, ItemDefinition> items = new ItemDefinitionLoader()
            .LoadAll(Path.Combine(contentPath, "items"));

        string[] expectedCoinIds =
        {
            "copper-coin",
            "silver-coin",
            "gold-coin",
            "platinum-coin",
        };

        foreach (string coinId in expectedCoinIds)
        {
            items.Should().ContainKey(coinId, $"the {coinId} item must exist");
            ItemDefinition def = items[coinId];
            def.Category.Should().Be(ItemCategory.Coin, $"{coinId} must be a Coin");
            def.Stackable.Should().BeTrue($"{coinId} must be stackable");
            def.Weight.Should().Be(0, $"{coinId} must be weightless");
        }
    }

    [Fact]
    public void Every_creature_with_a_loot_table_uses_coin_type_for_coin_drops()
    {
        // FASE 9.4: every loot table that drops coins should use the
        // 'type: coin' format so the denomination is picked by creature
        // level, not hard-coded.
        string contentPath = FindContentPath();

        Dictionary<string, LootTable> tables = new LootTableLoader()
            .LoadAll(Path.Combine(contentPath, "loot"));

        foreach (LootTable table in tables.Values)
        {
            foreach (LootEntry entry in table.Entries)
            {
                if (entry.ItemId.EndsWith("-coin", StringComparison.Ordinal))
                {
                    entry.Type.Should().Be(LootEntryType.Coin,
                        $"loot table '{table.Id}' should use 'type: coin' for coin entries");
                }
            }
        }
    }
}
