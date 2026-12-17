using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

public class PlainReport
{
    [Serializable]
    public class Entry
    {
        public string name;
        public int frames;
        public float duration;
        public int seed = 14;
    }
    public class InternalNote
    {
        public int value;
    }
    public string heading;
    public int revision = 4;
    public Entry[] rows;
    public InternalNote privateNote;
    public List<Entry> recent;
    public bool done;
    public string Summary() => heading + " " + revision + " " + rows[0].name + " " + rows[0].seed + " " +
        rows[1].frames + " " + recent[0].name + " " + (privateNote == null ? "missing" : "present");
}
public sealed class TreeProbe : MonoBehaviour
{
    public int checks;
    public string summary;
    public bool running;
    public string details;
    public string saved;
    void Verify(bool match)
    {
        if (!match)
            throw new InvalidOperationException("Tree check " + checks);
        checks++;
    }
    public void Start()
    {
        var report = JsonUtility.FromJson<PlainReport>("{\"heading\":\"Route\",\"privateNote\":{\"value\":10},\"rows\":[{\"name\":\"A\"},{\"name\":\"B\",\"frames\":78}],\"recent\":[{\"name\":\"Last\"}]}");
        details = report.Summary();
        saved = JsonUtility.ToJson(report);
        var target = transform;
        foreach (string label in new[] { "A", "B", "C" })
        {
            var child = new GameObject(label);
            child.transform.SetParent(target, false);
        }
        string names = "";
        foreach (Transform child in target)
        {
            names += child.name;
            if (names.Length == 1)
                new GameObject("D").transform.SetParent(target, false);
        }
        Verify(names == "ABCD");
        var e = target.GetEnumerator();
        Verify(e.MoveNext() && ((Transform)e.Current).name == "A");
        Verify(e.MoveNext() && ((Transform)e.Current).name == "B");
        e.Reset();
        Verify(e.MoveNext() && ((Transform)e.Current).name == "A");
        Verify(target.Cast<Transform>().Last().name == "D");
        Verify(report.rows.Last().name == "B");
        Verify(report.recent.Count() == 1);
        summary = details + "/" + names;
        running = true;
    }
}
