using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;

public sealed class CargoTrial : MonoBehaviour
{
    public sealed class ZoneComparer : IEqualityComparer<int>
    {
        readonly int cycle;
        public ZoneComparer(int cycle) { this.cycle = cycle; }
        public int GetHashCode(int zone) => zone % cycle;
        public bool Equals(int a, int b) => a % cycle == b % cycle;
    }

    [Serializable]
    public sealed class Rack
    {
        [SerializeField] public Dictionary<string, int> slots = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
    }

    [Serializable]
    public struct Cell : IEquatable<Cell>
    {
        public int row, column;
        public bool Equals(Cell other) => row == other.row && column == other.column;
        public override bool Equals(object other) => other is Cell cell && Equals(cell);
        // The deliberate collision exercises independent entries in the same bucket.
        public override int GetHashCode() => row;
    }

    [SerializeField] public Dictionary<string, int> stock = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
    [SerializeField] public Dictionary<string, Dictionary<int, string>> labels = new Dictionary<string, Dictionary<int, string>>();
    [SerializeField] public Dictionary<Cell, List<int>> routes = new Dictionary<Cell, List<int>>();
    [SerializeField] public Dictionary<int, Transform> links = new Dictionary<int, Transform>();
    [SerializeField] public Dictionary<int, int> tolls = new Dictionary<int, int>(new ZoneComparer(12));
    [SerializeField] public Rack rack = new Rack();
    [NonSerialized] public Dictionary<string, int> scratch = new Dictionary<string, int>();
    public int checks, count;
    public int[] values = new int[176];
    public bool finished;

    void Check(bool pass)
    {
        if(!pass)throw new InvalidOperationException("Dictionary check " + checks);
        checks++;
    }

    void Mark(int value) => values[count++] = value;

    void Start()
    {
        var a = new Cell {row = 3, column = 2};
        var b = new Cell {row = 3, column = 5};
        Check(stock.Count == 2 && stock.ContainsKey("bRiCk"));
        Check(stock.Comparer.Equals("BRICK", "brick"));
        Check(rack.slots["BLUE"] == 8 && scratch.Count == 0);
        Check(links[7] == transform.GetChild(0));
        Check(routes.Count == 2 && routes[a][0] == 5 && routes[b][0] == 13);
        Check(labels["North"][3] == "Quay" && labels["north"][3] == "Lock");
        Check(tolls[13] == 7 && tolls[26] == 8);
        Check(tolls.Comparer.Equals(2, 14));
        stock["brick"] += 6;
        scratch["note"] = 10;
        var copy = Instantiate(this);
        Check(copy.stock.Count == 2 && copy.stock["BRICK"] == 15);
        Check(copy.stock.Comparer.Equals("SALT", "salt"));
        Check(copy.scratch.Count == 0);
        Check(copy.links[7] != links[7] && copy.links[7] == copy.transform.GetChild(0));
        Check(copy.rack.slots["blue"] == 8);
        Check(copy.routes.Count == 2 && copy.routes[b][0] == 13);
        Check(copy.labels["North"][3] == "Quay" && copy.labels["north"][3] == "Lock");
        Check(copy.tolls[25] == 7 && copy.tolls[14] == 8);
        Check(!ReferenceEquals(tolls.Comparer, copy.tolls.Comparer));
        copy.tolls[13] = 19;
        Check(copy.tolls.Count == 2 && copy.tolls[1] == 19 && tolls[1] == 7);
        copy.routes[b][0] = 3;
        copy.labels["North"].Clear();
        copy.stock.Remove("sALt");
        copy.rack.slots.Clear();
        Check(routes[b][0] == 13 && copy.routes[b][0] == 3);
        Check(labels["North"].Count == 1 && copy.labels["North"].Count == 0);
        Check(stock.Count == 2 && copy.stock.Count == 1 && rack.slots.Count == 1);
        DestroyImmediate(copy.gameObject);

        foreach(string key in new [] {"", "--paint", "hello", "HELLO", "a\0b", "Straße", "Σσς", "İIıi", "🪐", "é\u030a"})
        {
            Mark(key.GetHashCode());
            Mark(((object)key).GetHashCode());
            Mark(EqualityComparer<string>.Default.GetHashCode(key));
            Mark(StringComparer.Ordinal.GetHashCode(key));
            Mark(StringComparer.OrdinalIgnoreCase.GetHashCode(key));
            Mark(key.GetHashCode(StringComparison.Ordinal));
            Mark(key.GetHashCode(StringComparison.OrdinalIgnoreCase));
            Mark(key.GetHashCode(StringComparison.InvariantCulture));
            Mark(key.GetHashCode(StringComparison.InvariantCultureIgnoreCase));
            Mark(key.GetHashCode(StringComparison.CurrentCulture));
            Mark(key.GetHashCode(StringComparison.CurrentCultureIgnoreCase));
            Mark(StringComparer.InvariantCulture.GetHashCode(key));
            Mark(StringComparer.InvariantCultureIgnoreCase.GetHashCode(key));
            Mark(StringComparer.CurrentCulture.GetHashCode(key));
            Mark(StringComparer.CurrentCultureIgnoreCase.GetHashCode(key));
        }
        Mark(Encoding.UTF8.GetHashCode());
        Mark(Encoding.Unicode.GetHashCode());
        Mark(Encoding.ASCII.GetHashCode());
        var latin = Encoding.GetEncoding(28591);
        var clone = (Encoding)latin.Clone();
        Mark(latin.GetHashCode());
        Mark(clone.GetHashCode());
        Mark(latin.Equals(clone) ? 1 : 0);
        Mark(EqualityComparer<Encoding>.Default.Equals(latin, clone) ? 1 : 0);
        Mark(latin.EncoderFallback.GetHashCode());
        Mark(latin.DecoderFallback.GetHashCode());
        foreach(var octet in latin.GetBytes("Āā—€Ω🪐"))Mark(octet);
        var utf = new UTF8Encoding(false, true);
        Mark(utf.GetHashCode());
        Mark(utf.EncoderFallback.GetHashCode());
        Mark(utf.DecoderFallback.GetHashCode());
        Mark(ReferenceEquals(EncoderFallback.ReplacementFallback, Encoding.ASCII.EncoderFallback) ? 1 : 0);
        clone.EncoderFallback = new EncoderReplacementFallback("!");
        Mark(clone.GetHashCode());
        Mark(latin.Equals(clone) ? 1 : 0);
        var wide = Encoding.GetEncoding(12000, new EncoderReplacementFallback("!"), new DecoderReplacementFallback("oops"));
        Mark(wide.GetMaxCharCount(5));
        Mark(wide.GetHashCode());
        Mark(wide.EncoderFallback.GetHashCode());
        Mark(wide.DecoderFallback.GetHashCode());
        Check(count == 176);
        finished = true;
    }
}
