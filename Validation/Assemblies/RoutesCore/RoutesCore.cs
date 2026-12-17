using System;
using System.Collections.Generic;

namespace RouteLab
{
    // Exercise foreign enum metadata in both attributes and default values.
    // Retain a non-default backing type and a value wider than a byte.
    public enum TrackSurface : ushort
    {
        Road = 7,
        Mountain = 1025
    }

    [AttributeUsage(AttributeTargets.Class)]
    public sealed class RouteAttribute : Attribute
    {
        public readonly TrackSurface surface;
        public TrackSurface[] Alternatives { get; set; }
        public RouteAttribute(TrackSurface surface) => this.surface = surface;
    }

    public interface ISample<T>
    {
#if UNITY_EDITOR
        string Inspector();
#endif
        T At(int i);
        int Count
        {
            get;
        }
    }
    [Serializable]
    public class Path<T> where T : ISample<int>
    {
        public T track;
        public T[] alternatives;
        public int Sum() => Routes.Total<T>(track);
        public int Branch(int index) => Routes.Total<T>(alternatives[index]);
        public int Group<U>(List<U[]> routes) where U : ISample<int>
        {
            int value = 0;
            foreach (var group in routes)
                foreach (var item in group)
                    value += Routes.Total(item);
            return value;
        }
    }
    public abstract class Track<T> : ISample<T>
    {
#if UNITY_EDITOR
        public string Inspector() => "editor";
        public int editorField;
#endif
        public abstract T At(int i);
        public abstract int Count
        {
            get;
        }
    }

    public static class Routes
    {
        public static int Total<T>(T track) where T : ISample<int>
        {
            int sum = 0;
            for (int i = 0; i < track.Count; i++)
                sum += track.At(i);
            return sum;
        }

        public static int Join<T, U>(T a, U b) where T : ISample<int> where U : ISample<int>
            => Total(a) * 10 + Total(b);
    }
}
