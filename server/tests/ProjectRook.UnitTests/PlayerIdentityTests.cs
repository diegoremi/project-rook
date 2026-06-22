using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class PlayerIdentityTests
{
    [Fact]
    public void GenerateDisplayName_produces_guest_prefix()
    {
        string name = PlayerIdentity.GenerateDisplayName("player-abcd1234");

        name.Should().StartWith("Guest-");
    }

    [Fact]
    public void GenerateDisplayName_uses_last_four_chars_of_player_id()
    {
        string name = PlayerIdentity.GenerateDisplayName("player-abcd1234");

        name.Should().Be("Guest-1234");
    }

    [Fact]
    public void GenerateDisplayName_handles_short_player_id()
    {
        string name = PlayerIdentity.GenerateDisplayName("ab");

        name.Should().Be("Guest-ab");
    }

    [Fact]
    public void GenerateColor_returns_hex_color()
    {
        string color = PlayerIdentity.GenerateColor("player-abcd1234");

        color.Should().StartWith("#");
        color.Should().HaveLength(7);
    }

    [Fact]
    public void GenerateColor_returns_consistent_color_for_same_player_id()
    {
        string color1 = PlayerIdentity.GenerateColor("player-abcd1234");
        string color2 = PlayerIdentity.GenerateColor("player-abcd1234");

        color1.Should().Be(color2);
    }

    [Fact]
    public void GenerateColor_returns_a_value_from_the_palette()
    {
        string color = PlayerIdentity.GenerateColor("player-abcd1234");

        string[] palette =
        [
            "#eac54f", "#58a6ff", "#f778ba", "#56d364", "#ff7b72",
            "#bc8cff", "#79c0ff", "#ffa657", "#d2a8ff", "#7ee787",
        ];

        palette.Should().Contain(color);
    }

    [Fact]
    public void GenerateDisplayName_produces_different_names_for_different_ids()
    {
        string name1 = PlayerIdentity.GenerateDisplayName("player-aaaa1111");
        string name2 = PlayerIdentity.GenerateDisplayName("player-bbbb2222");

        name1.Should().NotBe(name2);
    }
}
