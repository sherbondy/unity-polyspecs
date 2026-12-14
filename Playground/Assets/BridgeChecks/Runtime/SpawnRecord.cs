using System;
using System.Collections.Generic;
using UnityEngine;
namespace PolySpecs.Checks
{
    public sealed class SpawnRecord : ScriptableObject, ISerializationCallbackReceiver
    {
        [Serializable] public sealed class Page
        {
            public int mark=12;
            public List<int> slots=new List<int>{1,2};
        }

        public int points=4;
        public Page page=new Page();
        public SpawnRecord next;
        [NonSerialized] public int life;
        [NonSerialized] public int awakeValue;
        [NonSerialized] public int restored,before;
        [NonSerialized] public int transient=26;
        [SerializeField] int hidden=32;
        public int Hidden {get=>hidden;set=>hidden=value;}
        public void OnBeforeSerialize()=>before++;
        public void OnAfterDeserialize()=>restored++;
        void Awake(){life=life*10+1;awakeValue=points;}
        void OnEnable()=>life=life*10+2;
        void OnDisable()=>life=life*10+3;
        void OnDestroy()=>life=life*10+4;
    }
}
