using System;
using System.Collections.Generic;

namespace RouteLab
{
    [Serializable]
    public sealed class Circuit : Track<int>
    {
        public int[] nodes;
        public override int Count => nodes.Length;
        public override int At(int i)
        {
#if UNITY_EDITOR
            return nodes[i] + 900;
#else
            return nodes[i];
#endif
        }

        public int Distance() => Routes.Total(this);
    }
    [Serializable]
    public struct Shortcut : ISample<int>
    {
#if UNITY_EDITOR
        public string Inspector() => "editor";
#endif
        public int length;
        public int Count => 2;
        public int At(int i) => length + i;
    }
    public sealed class Race
    {
        public int Score(Path<Circuit> path, Shortcut track)
            => Routes.Join(path.track, track);

        public int Rank<T>(List<T[]> sets) where T : ISample<int>
            => new Path<T>().Group<T>(sets);
    }
}
