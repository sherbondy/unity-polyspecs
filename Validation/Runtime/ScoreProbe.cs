using System;
using UnityEngine;
public class ScoreProbe : MonoBehaviour
{
    public int checks;
    public string summary, encoded;
    public bool running;
    void Verify(bool v)
    {
        if (!v)
            throw new InvalidOperationException("Score " + checks);
        checks++;
    }
    public void Start()
    {
        var a = ScoreRecord.Make();
        a.direction = new Vector3(.1f, .5f, -1);
        a.pair = Vector2Int.one;
        a.offset = Vector3Int.right;
        a.ink = new Color32(23, 98, 112, 18);
        a.rect = new RectInt(1, 2, 3, 4);
        a.bounds = new Bounds(Vector3.up, Vector3.one * 2);
        a.blocks = new BoundsInt(2, 4, 6, 3, 5, 7);
        a.layers = 3;
        a.matrix = Matrix4x4.Translate(new Vector3(1, 2, 3));
        encoded = JsonUtility.ToJson(a);
        var b = JsonUtility.FromJson<ScoreRecord>(encoded);
        Verify(b.time == .1d);
        Verify(b.mask == ulong.MaxValue);
        Verify(b.id == long.MinValue);
        Verify(b.letter == 'A');
        Verify(b.Hidden);
        Verify(b.history != null && b.history.Count == 0);
        Verify(b.words.Length == 3 && b.words[1] == "");
        Verify(b.first.name == "preset" && b.first.frames == 12);
        Verify(b.next.Length == 1 && b.next[0].name == "D");
        Verify(b.layers.value == 3);
        Verify(b.pair.x == 1 && b.offset.x == 1);
        Verify(b.rect.x == 1 && b.rect.height == 4);
        Verify(b.ink.b == 112 && b.ink.a == 18);
        Verify(b.matrix.m03 == 1 && b.matrix.m23 == 3);
        Verify(b.bounds.extents.y == 1 && b.blocks.size.z == 7);
        Verify(b.area.height == -2 && b.area.x == 2.3f);
        var c = (ScoreRecord)JsonUtility.FromJson(encoded, typeof(ScoreRecord));
        Verify(c.mask == b.mask && c.id == b.id);
        var old = c.labels;
        var oldArray = c.next;
        var orig = c.next[0];
        JsonUtility.FromJsonOverwrite("{\"next\":[{\"duration\":1.25}],\"first\":{\"name\":\"abc\"},\"labels\":[\"new\",\"other\"],\"direction\":{\"y\":-1}}", c);
        Verify(c.next == oldArray && c.next[0] == orig);
        Verify(c.next[0].name == "D" && c.next[0].duration == 1.25f);
        Verify(c.labels == old && old.Count == 2 && old[0] == "new");
        Verify(c.direction.x == .1f && c.direction.y == -1 && c.direction.z == -1);
        Verify(c.first.name == "abc" && c.first.frames == 12);
        var d = JsonUtility.FromJson<ScoreRecord>("{}");
        Verify(d.player == null && d.first != null && d.first.seed == 14 && d.next == null && d.history.Count == 0 && d.labels[0] == "init");
        Verify(JsonUtility.ToJson(b) == encoded);
        var spaced = JsonUtility.ToJson(b, true);
        Verify(JsonUtility.ToJson(JsonUtility.FromJson<ScoreRecord>(spaced)) == encoded);
        summary = b.area.width + " " + b.letter + " " + d.first.seed + " " + c.labels.Count;
        running = true;
    }
}
