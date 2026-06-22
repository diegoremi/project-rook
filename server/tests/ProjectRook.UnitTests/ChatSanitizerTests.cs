using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class ChatSanitizerTests
{
    [Fact]
    public void Null_input_returns_empty()
    {
        ChatSanitizer.Sanitize(null!, 200).Should().BeEmpty();
    }

    [Fact]
    public void Whitespace_only_input_returns_empty()
    {
        ChatSanitizer.Sanitize("   \t\n  ", 200).Should().BeEmpty();
    }

    [Fact]
    public void Empty_string_returns_empty()
    {
        ChatSanitizer.Sanitize("", 200).Should().BeEmpty();
    }

    [Fact]
    public void Simple_text_is_preserved()
    {
        ChatSanitizer.Sanitize("Hello world", 200).Should().Be("Hello world");
    }

    [Fact]
    public void Leading_and_trailing_whitespace_is_trimmed()
    {
        ChatSanitizer.Sanitize("  Hello  ", 200).Should().Be("Hello");
    }

    [Fact]
    public void Multiple_spaces_are_collapsed_to_one()
    {
        ChatSanitizer.Sanitize("Hello     world", 200).Should().Be("Hello world");
    }

    [Fact]
    public void Tabs_and_newlines_are_collapsed_to_spaces()
    {
        ChatSanitizer.Sanitize("Hello\t\nworld", 200).Should().Be("Hello world");
    }

    [Fact]
    public void Control_characters_are_stripped()
    {
        ChatSanitizer.Sanitize("Hello\x01\x02world", 200).Should().Be("Helloworld");
    }

    [Fact]
    public void Text_exceeding_max_length_is_truncated()
    {
        ChatSanitizer.Sanitize("ABCDEFGHIJ", 5).Should().Be("ABCDE");
    }

    [Fact]
    public void Text_at_exact_max_length_is_preserved()
    {
        ChatSanitizer.Sanitize("ABCDE", 5).Should().Be("ABCDE");
    }

    [Fact]
    public void IsValid_returns_false_for_empty_string()
    {
        ChatSanitizer.IsValid("").Should().BeFalse();
    }

    [Fact]
    public void IsValid_returns_false_for_whitespace_only()
    {
        ChatSanitizer.IsValid("   ").Should().BeFalse();
    }

    [Fact]
    public void IsValid_returns_true_for_non_empty_text()
    {
        ChatSanitizer.IsValid("Hello").Should().BeTrue();
    }

    [Fact]
    public void Zero_max_length_throws()
    {
        var act = () => ChatSanitizer.Sanitize("Hello", 0);
        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Normal_text_with_punctuation_is_preserved()
    {
        ChatSanitizer.Sanitize("Hello, world!", 200).Should().Be("Hello, world!");
    }
}
