namespace ProjectRook.Domain;

public static class ChatSanitizer
{
    public static string Sanitize(string input, int maxLength)
    {
        if (maxLength <= 0)
        {
            throw new ArgumentException("Max length must be positive.", nameof(maxLength));
        }

        if (string.IsNullOrWhiteSpace(input))
        {
            return string.Empty;
        }

        string trimmed = input.Trim();
        string collapsed = CollapseWhitespace(trimmed);
        string truncated = collapsed.Length > maxLength ? collapsed[..maxLength] : collapsed;
        return truncated;
    }

    public static bool IsValid(string sanitized)
    {
        return !string.IsNullOrWhiteSpace(sanitized) && sanitized.Length > 0;
    }

    private static string CollapseWhitespace(string input)
    {
        var builder = new System.Text.StringBuilder(input.Length);
        bool previousWasSpace = false;

        foreach (char c in input)
        {
            if (char.IsWhiteSpace(c))
            {
                if (!previousWasSpace)
                {
                    builder.Append(' ');
                    previousWasSpace = true;
                }
                continue;
            }

            if (char.IsControl(c))
            {
                continue;
            }

            builder.Append(c);
            previousWasSpace = false;
        }

        return builder.ToString();
    }
}
