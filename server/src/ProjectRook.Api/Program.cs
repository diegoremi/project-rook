using Microsoft.EntityFrameworkCore;
using ProjectRook.Api.GameLoop;
using ProjectRook.Api.Hubs;
using ProjectRook.Api.MapLoading;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Game;
using ProjectRook.Game.Banks;
using ProjectRook.Game.Npcs;
using ProjectRook.Game.Quests;
using ProjectRook.Game.World;
using ProjectRook.Infrastructure;
using ProjectRook.Infrastructure.Auth;
using ProjectRook.Infrastructure.Persistence;
using ProjectRook.Infrastructure.Security;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

builder.Services.AddHealthChecks();

builder.Services.AddCors(options =>
{
    options.AddPolicy("ClientDev", policy =>
    {
        string[] allowedOrigins = builder.Configuration
            .GetSection("Cors:AllowedOrigins")
            .Get<string[]>() ?? ["http://localhost:5173"];

        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

builder.Services.AddSignalR();

builder.Services.AddControllers();

string contentPath = ResolveContentPath(builder.Environment.ContentRootPath,
    builder.Configuration["Content:BasePath"] ?? "../../../content");

string mapPath = Path.Combine(contentPath, "maps", "harbor-village.json");

var mapLoader = new TiledMapLoader();
TiledMap tiledMap = mapLoader.Load(mapPath);

builder.Services.AddSingleton(tiledMap.GameMap);

int cooldownMs = builder.Configuration.GetValue("Movement:CooldownMs", 250);
builder.Services.AddSingleton<MovementHandler>(sp =>
{
    IClock clock = sp.GetRequiredService<IClock>();
    return new MovementHandler(clock, TimeSpan.FromMilliseconds(cooldownMs));
});

int chatMinIntervalMs = builder.Configuration.GetValue("Chat:MinIntervalMs", 500);
builder.Services.AddSingleton<ChatRateLimiter>(sp =>
{
    IClock clock = sp.GetRequiredService<IClock>();
    return new ChatRateLimiter(clock, TimeSpan.FromMilliseconds(chatMinIntervalMs));
});

string itemsPath = Path.Combine(contentPath, "items");
var itemLoader = new ItemDefinitionLoader();
Dictionary<string, ItemDefinition> itemDefinitions = itemLoader.LoadAll(itemsPath);

string lootPath = Path.Combine(contentPath, "loot");
var lootLoader = new LootTableLoader();
Dictionary<string, LootTable> lootTables = lootLoader.LoadAll(lootPath);

string creaturesPath = Path.Combine(contentPath, "creatures");
var creatureLoader = new CreatureDefinitionLoader();
Dictionary<string, CreatureDefinition> creatureDefinitions = creatureLoader.LoadAll(creaturesPath);

string spawnsPath = Path.Combine(contentPath, "spawns");
var spawnLoader = new SpawnLoader();
IReadOnlyList<SpawnEntry> spawnEntries = spawnLoader.LoadAll(spawnsPath);

string npcsPath = Path.Combine(contentPath, "npcs");
var npcLoader = new NpcDefinitionLoader();
Dictionary<string, NpcDefinition> npcDefinitions = npcLoader.LoadAll(npcsPath);

string shopsPath = Path.Combine(contentPath, "shops");
var shopLoader = new ShopDefinitionLoader();
Dictionary<string, ShopDefinition> shopDefinitions = shopLoader.LoadAll(shopsPath);

string questsPath = Path.Combine(contentPath, "quests");
var questLoader = new QuestDefinitionLoader();
Dictionary<string, QuestDefinition> questDefinitions = questLoader.LoadAll(questsPath);

builder.Services.AddSingleton(itemDefinitions);
builder.Services.AddSingleton(lootTables);
builder.Services.AddSingleton(creatureDefinitions);
builder.Services.AddSingleton(spawnEntries);
builder.Services.AddSingleton(npcDefinitions);
builder.Services.AddSingleton(shopDefinitions);
builder.Services.AddSingleton(questDefinitions);

builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddSingleton<IRandom, SystemRandom>();

string connectionString = builder.Configuration.GetConnectionString("Postgres")
    ?? throw new InvalidOperationException("ConnectionStrings:Postgres is required.");

builder.Services.AddRookPersistence(connectionString);

builder.Services.AddScoped<IPasswordHasher, Pbkdf2PasswordHasher>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ICharacterService, CharacterService>();

builder.Services.AddSingleton<SessionStore>(sp =>
{
    GameMap map = sp.GetRequiredService<GameMap>();
    var items = sp.GetRequiredService<Dictionary<string, ItemDefinition>>();
    var quests = sp.GetRequiredService<Dictionary<string, QuestDefinition>>();
    return new SessionStore(map, items, quests);
});

builder.Services.AddSingleton<CreatureManager>(sp =>
{
    IClock clock = sp.GetRequiredService<IClock>();
    IRandom random = sp.GetRequiredService<IRandom>();
    GameMap map = sp.GetRequiredService<GameMap>();
    var defs = sp.GetRequiredService<Dictionary<string, CreatureDefinition>>();
    var manager = new CreatureManager(defs, clock, random, map);

    var spawns = sp.GetRequiredService<IReadOnlyList<SpawnEntry>>();
    foreach (SpawnEntry entry in spawns)
    {
        if (map.IsWalkable(entry.X, entry.Y))
        {
            manager.Spawn(entry.CreatureId, new Position(entry.X, entry.Y));
        }
    }

    return manager;
});

builder.Services.AddSingleton<CorpseManager>(sp =>
{
    IClock clock = sp.GetRequiredService<IClock>();
    var defs = sp.GetRequiredService<Dictionary<string, ItemDefinition>>();
    return new CorpseManager(clock, defs);
});

builder.Services.AddSingleton<LootGenerator>(sp =>
{
    var tables = sp.GetRequiredService<Dictionary<string, LootTable>>();
    var defs = sp.GetRequiredService<Dictionary<string, ItemDefinition>>();
    return new LootGenerator(tables, defs);
});

builder.Services.AddSingleton<GameWorld>(sp =>
{
    CreatureManager manager = sp.GetRequiredService<CreatureManager>();
    CorpseManager corpseManager = sp.GetRequiredService<CorpseManager>();
    LootGenerator lootGenerator = sp.GetRequiredService<LootGenerator>();
    IRandom random = sp.GetRequiredService<IRandom>();
    IClock clock = sp.GetRequiredService<IClock>();
    return new GameWorld(manager, corpseManager, lootGenerator, random, clock);
});

builder.Services.AddSingleton<NpcManager>(sp =>
{
    var npcDefs = sp.GetRequiredService<Dictionary<string, NpcDefinition>>();
    var manager = new NpcManager();
    foreach (NpcPlacement placement in tiledMap.Npcs)
    {
        if (!npcDefs.TryGetValue(placement.NpcId, out NpcDefinition? def))
        {
            throw new InvalidOperationException(
                $"Map references unknown NPC '{placement.NpcId}' at ({placement.Position.X}, {placement.Position.Y}).");
        }

        if (!tiledMap.GameMap.IsWalkable(placement.Position.X, placement.Position.Y))
        {
            throw new InvalidOperationException(
                $"NPC '{placement.NpcId}' is placed on a non-walkable tile ({placement.Position.X}, {placement.Position.Y}).");
        }

        manager.Register(new NpcInstance($"npc-{placement.NpcId}", def, placement.Position));
    }
    return manager;
});

builder.Services.AddSingleton<DialogueEngine>(sp =>
{
    DialogueEngine engine = new();
    engine.QuestDefinitions = sp.GetRequiredService<Dictionary<string, QuestDefinition>>();
    return engine;
});
builder.Services.AddSingleton<ShopService>(sp =>
{
    var shops = sp.GetRequiredService<Dictionary<string, ShopDefinition>>();
    var items = sp.GetRequiredService<Dictionary<string, ItemDefinition>>();
    return new ShopService(shops, items);
});

builder.Services.AddSingleton<QuestService>(sp =>
{
    var quests = sp.GetRequiredService<Dictionary<string, QuestDefinition>>();
    return new QuestService(quests);
});

builder.Services.AddSingleton<DoorManager>(sp =>
    new DoorManager(tiledMap.Doors, new[] { "mine-door" }));

builder.Services.AddSingleton<GroundItemManager>();
builder.Services.AddHostedService<GroundItemCleanupService>();

builder.Services.AddSingleton<BankService>(sp =>
    new BankService(sp.GetRequiredService<Dictionary<string, ItemDefinition>>()));
builder.Services.AddScoped<IBankRepository, BankRepository>();
builder.Services.AddHostedService<BankLoadService>();

builder.Services.AddHostedService<GameLoopService>();
builder.Services.AddHostedService<CharacterSaveService>();

int interestRadius = builder.Configuration.GetValue("Interest:Radius", 10);
int chatMaxLength = builder.Configuration.GetValue("Chat:MaxLength", 200);
bool invincible = builder.Configuration.GetValue("Debug:Invincible", false);
builder.Services.AddSingleton(new GameHubOptions(interestRadius, chatMaxLength, invincible));

Console.WriteLine($"[ProjectRook] Debug:Invincible = {invincible} (env={builder.Environment.EnvironmentName})");

WebApplication app = builder.Build();

using (IServiceScope scope = app.Services.CreateScope())
{
    RookDbContext db = scope.ServiceProvider.GetRequiredService<RookDbContext>();
    bool applyMigrations = app.Configuration.GetValue("Persistence:ApplyMigrationsOnStartup", true);
    if (applyMigrations)
    {
        await db.Database.MigrateAsync();
    }
}

app.UseCors("ClientDev");

app.MapHealthChecks("/health");
app.MapControllers();
app.MapHub<GameHub>("/gamehub");

app.Run();

static string ResolveContentPath(string contentRoot, string configuredPath)
{
    string candidate = Path.GetFullPath(Path.Combine(contentRoot, configuredPath));
    if (Directory.Exists(candidate))
    {
        return candidate;
    }

    DirectoryInfo? dir = new(contentRoot);
    while (dir is not null)
    {
        string fallback = Path.Combine(dir.FullName, "content");
        if (Directory.Exists(fallback))
        {
            return fallback;
        }
        dir = dir.Parent;
    }

    return candidate;
}

public partial class Program;
