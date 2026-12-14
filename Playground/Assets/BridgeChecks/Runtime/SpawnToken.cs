using System;
using System.Collections.Generic;
using UnityEngine;
namespace PolySpecs.Checks
{
    [RequireComponent(typeof(BoxCollider))]
    [DefaultExecutionOrder(-23)]
    public sealed class SpawnToken : MonoBehaviour
    {
        public SpawnToken peer;
        public SpawnRecord record;
        public Transform target;
        public int value=6;
        public int[] items=new int[]{3,4};
        public List<Transform> path=new List<Transform>();
        [SerializeField] int hidden=7;
        [NonSerialized] public int transient=8;
        [NonSerialized] public int life,pulses,updates,late,awakeValue;
        int cache=9;
        public int Hidden {get=>hidden;set=>hidden=value;}
        public int Cache {get=>cache;set=>cache=value;}
        void Awake(){life=life*10+1;awakeValue=value;}
        void OnEnable()=>life=life*10+2;
        void Start()=>life=life*10+3;
        void Update()=>updates++;
        void LateUpdate()=>late++;
        void OnDisable()=>life=life*10+4;
        void OnDestroy()=>life=life*10+5;
        void Flash(int strength)=>pulses+=strength;
        void Wink()=>pulses++;
        public void Retire()=>DestroyImmediate(this);
    }
}
