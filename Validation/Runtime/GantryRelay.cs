using System;
using UnityEngine;

namespace PolySpecs.Measurements.Depot
{
    public sealed class GantryRelay : MonoBehaviour, ISerializationCallbackReceiver
    {
        public GantryRelay peer;
        public Transform marker;
        public BoxCollider door;
        public SpriteRenderer sign;
        public GantryRelay[] path;
        [SerializeField] int capacity=4;
        [NonSerialized] public int awakeCount,enabledCount,disabledCount,starts,readCapacity;
        public int Delivered { get; private set; }
        public int Capacity { get => capacity; set => capacity=value; }

        public void OnAfterDeserialize(){ readCapacity=capacity; }
        public void OnBeforeSerialize(){}
        void Awake(){ awakeCount++; }
        void OnEnable(){ enabledCount++; }
        void OnDisable(){ disabledCount++; }
        void Start(){ starts++; }

        public bool Deliver(int units){
            if(units<1||Delivered+units>capacity)return false;
            Delivered+=units;
            marker.localPosition+=new Vector3(.125f*units,0,0);
            sign.flipX=Delivered<capacity;
            door.enabled=Delivered<capacity;
            return true;
        }
    }
}
