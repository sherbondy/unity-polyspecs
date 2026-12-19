using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements.Depot
{
    [Serializable]
    public struct Stop
    {
        public string station;
        public Vector2Int cell;
        public float seconds;
        public Color tint;
    }

    public enum Service { Local, Express, Night }

    public sealed class DepotRoute : ScriptableObject, ISerializationCallbackReceiver
    {
        public DepotRoute next;
        public DepotStation terminal;
        public List<Stop> stops = new List<Stop>();
        public int[] fares;
        public Service service;
        public long lineId;
        [SerializeField] string destination;
        [NonSerialized] public int parsed;
        [NonSerialized] public string display;
        public string Destination { get => destination; set => destination = value; }

        public void OnBeforeSerialize() { }
        public void OnAfterDeserialize() { parsed = stops == null ? -1 : stops.Count; }
        void OnEnable() { display = destination + " / " + parsed; }
    }
}
