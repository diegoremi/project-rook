namespace ProjectRook.Api.GameLoop;

public readonly record struct VisibilityChanges<T>(
    HashSet<string> VisibleIds,
    IReadOnlyList<string> Left,
    IReadOnlyList<T> Entered)
{
    public static VisibilityChanges<T> Compare(
        HashSet<string> previous,
        IReadOnlyList<T> visible,
        Func<T, string> getId)
    {
        // The usual tick has the same IDs in the same order. Reuse the session's set
        // without mutating it or allocating temporary collections.
        if (previous.Count == visible.Count)
        {
            int index = 0;
            foreach (string id in previous)
            {
                if (getId(visible[index]) != id)
                {
                    break;
                }
                index++;
            }
            if (index == visible.Count)
            {
                return new(previous, [], []);
            }
        }

        var current = new HashSet<string>(visible.Count);
        var entered = new List<T>();
        for (int i = 0; i < visible.Count; i++)
        {
            T item = visible[i];
            string id = getId(item);
            current.Add(id);
            if (!previous.Contains(id))
            {
                entered.Add(item);
            }
        }

        var left = new List<string>();
        foreach (string id in previous)
        {
            if (!current.Contains(id))
            {
                left.Add(id);
            }
        }
        return new(current, left, entered);
    }
}
