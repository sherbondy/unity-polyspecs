using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Serialization;

public class ScoreRecord
{
    public string player;
    [FormerlySerializedAs("levels")] public int stage = 5;
    [SerializeField] private bool hidden = true;
    public bool Hidden => hidden;
    public long id;
    public ulong mask;
    public double time;
    public char letter;
    public Vector3 direction;
    public Color color;
    public Rect area;
    public PlainReport.Entry first;
    public PlainReport.Entry[] next;
    public List<PlainReport.Entry> history;
    public List<int> counts;
    public string[] words;
    public List<string> labels = new List<string> { "init" };
    public List<PlainReport.Entry> initialized = new List<PlainReport.Entry> { new PlainReport.Entry { name = "first", seed = 13 } };
    public PlainReport.InternalNote helper;
    public Vector2Int pair;
    public Vector3Int offset;
    public Bounds bounds;
    public BoundsInt blocks;
    public RectInt rect;
    public Plane plane;
    public Color32 ink;
    public LayerMask layers;
    public Matrix4x4 matrix;
    public static ScoreRecord Make() => new ScoreRecord
    {
        stage = 3,
        letter = 'A',
        id = long.MinValue,
        mask = ulong.MaxValue,
        time = .1d,
        area = new Rect(2.3f, 4, 1, -2),
        color = new Color(.11f, .7f, .9f, 1),
        direction = Vector3.up,
        first = new PlainReport.Entry { frames = 12, name = "preset" },
        next = new[] { new PlainReport.Entry { name = "D" } },
        counts = new List<int> { 7, 2 },
        labels = new List<string> { "ok" },
        words = new[] { "one", null, "three" }
    };
}
