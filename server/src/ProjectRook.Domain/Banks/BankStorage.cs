namespace ProjectRook.Domain.Banks;

public sealed class BankStorage
{
    public Guid CharacterId { get; set; }
    public string SlotsJson { get; set; } = "[]";
    public int Capacity { get; set; } = 200;
    public DateTimeOffset LastSavedAt { get; set; }
}
