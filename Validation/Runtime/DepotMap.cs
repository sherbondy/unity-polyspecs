using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements.Depot
{
    [Serializable]
    public abstract class Rider
    {
        public int ticket;
        [SerializeReference] public Rider partner;
        public abstract int Fare(int leg);
    }

    [Serializable]
    public sealed class Adult : Rider
    {
        public float rate;
        public override int Fare(int leg) => ticket+Mathf.RoundToInt(rate*leg);
    }

    [Serializable]
    public sealed class Child : Rider
    {
        public int discount;
        public override int Fare(int leg) => ticket-discount;
    }

    public sealed class DepotMap : ScriptableObject
    {
        [SerializeReference] public Rider owner;
        [SerializeReference] public List<Rider> passengers;
        [SerializeReference] public Rider[] reserved;
        public string[] lines;
        public byte[] indicators;
        public char symbol;
        public Vector3Int cell;
        public Color32 signal;
        public BoundsInt zone;
        public RectInt label;
        public Rect image;
        public Matrix4x4 conversion;
        public AnimationCurve travel;
        public Gradient tint;
    }
}
