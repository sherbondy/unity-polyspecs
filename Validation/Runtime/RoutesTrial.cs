using System;
using System.Collections.Generic;
using UnityEngine;
using RouteLab;

[Route(TrackSurface.Mountain, Alternatives = new[] { TrackSurface.Road, TrackSurface.Mountain })]
public sealed class RoutesTrial : MonoBehaviour
{
    public Path<Circuit> primary = new Path<Circuit>
    {
        track = new Circuit { nodes = new[] { 1, 3, 7 } },
        alternatives = new[] { new Circuit { nodes = new[] { 5, 8 } } }
    };
    public Path<Shortcut> secondary = new Path<Shortcut> { track = new Shortcut { length = 3 } };
    public int checks;
    public string summary;
    void Check(bool ok)
    {
        if (!ok)
            throw new InvalidOperationException("Routes check " + checks);
        checks++;
    }
    // Writing this parameter constant requires resolving a different assembly.
    static int Width(TrackSurface surface = TrackSurface.Mountain)
        => surface == TrackSurface.Mountain ? 11 : 13;

    void Start()
    {
        var shortCut = secondary.track;
        var current = primary.track;
        var race = new Race();
        Check(primary.Sum() == Width());
        Check(secondary.Sum() == 7);
        Check(primary.Branch(0) == Width(TrackSurface.Road));
        Check(race.Score(primary, shortCut) == 117);
        Check(current.Distance() == 11);
        Check(Routes.Total(shortCut) == 7);
        Check(Routes.Join(shortCut, current) == 81);
        Check(race.Rank(new List<Shortcut[]> { new[] { shortCut, new Shortcut { length = 5 } } }) == 18);
        Check(race.Rank(new List<Circuit[]> { new[] { current }, primary.alternatives }) == 24);
        Check(primary.Group(new List<Shortcut[]> { new[] { shortCut } }) == 7);
        ISample<int> route = current;
        Check(route.At(1) == 3 && route.Count == 3);
        route = shortCut;
        Check(route.At(1) == 4 && route.Count == 2);
        Check(typeof(Circuit).AssemblyQualifiedName.StartsWith("RouteLab.Circuit, Routes.Tracks,"));
        Check(typeof(Path<Circuit>).AssemblyQualifiedName.StartsWith("RouteLab.Path`1[[RouteLab.Circuit, Routes.Tracks,"));
        Check(typeof(Path<Circuit>).FullName.Contains("RouteLab.Circuit, Routes.Tracks,"));
        Check(typeof(Path<Circuit>).Assembly.GetName().Name == "Routes.Core");
        Check(typeof(Circuit).Assembly.GetName().Name == "Routes.Tracks");
        summary = "Routes PASS";
    }
}
