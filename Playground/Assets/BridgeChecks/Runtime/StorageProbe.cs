using System;
using System.IO;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class StorageProbe : MonoBehaviour
    {
        [Flags] public enum Flags { None=0, Map=1, Keys=2 }
        [Serializable] public struct Slot
        {
            public string item;
            public int count;
            public Color color;
        }
        [Serializable] public sealed class Progress
        {
            public int day=41;
            public bool started;
            public string title;
            public Vector3 position;
            public Vector2Int spawn;
            public Flags flags;
            public List<Slot> slots;
            public int[] levels;
            [SerializeField] float volume=.25f;
            [NonSerialized] public int temporary;
            public int Total => slots[0].count+levels[1];
            public float Volume => volume;
        }

        public string written,edited,empty;
        public int score,capacity,hits,cleanup;
        public bool deleted,canRead;
        sealed class Scope : IDisposable
        {
            public StorageProbe owner;
            public void Dispose(){owner.cleanup=owner.cleanup*10+1;}
        }
        void CheckCleanup(bool fail)
        {
            try{
                using(var scope=new Scope{owner=this}){
                    if(fail)throw new Exception("test");
                    return;
                }
            }finally{cleanup=cleanup*10+2;}
        }
        void Start()
        {
            Measure();
            if(canRead&&deleted&&score==111&&capacity==32&&hits==87&&cleanup==12123)
                Debug.Log("Storage round trip PASS");
        }

        public void Measure()
        {
            var progress=new Progress{
                day=8,started=true,title="🌿 moon / moss",position=new Vector3(-1.25f,2,4),
                spawn=new Vector2Int(3,-7),temporary=86,flags=Flags.Map|Flags.Keys,
                slots=new List<Slot>{new Slot{item="Saffron",count=21,color=Color.green}},
                levels=new[]{5,7,11}
            };
            string root=Application.persistentDataPath;
            string path=Path.Combine(root,"PolySpecs_StorageProbe_Temporary_v4b.json");
            if(File.Exists(path))return;
            written=JsonUtility.ToJson(progress);
            File.WriteAllText(path,written);
            canRead=File.Exists(path);
            var result=JsonUtility.FromJson<Progress>(File.ReadAllText(path));
            File.Delete(path);
            deleted=!File.Exists(path);
            JsonUtility.FromJsonOverwrite("{\"day\":14,\"volume\":0.75,\"unrecognized\":true}",result);
            edited=JsonUtility.ToJson(result);
            empty=JsonUtility.ToJson(JsonUtility.FromJson<Progress>("{}"));
            score=result.Total+result.day+result.temporary+result.spawn.y+Mathf.RoundToInt(result.Volume*100);
            if(result.flags.HasFlag(Flags.Keys))score++;
            result.slots.Capacity=32;
            capacity=result.slots.Capacity;
            var counters=new Dictionary<int,int>{{3,9},{5,12}};
            IEnumerable<KeyValuePair<int,int>> view=counters;
            foreach(var (key,value) in view)hits+=key*value;
            CheckCleanup(false);
            try{CheckCleanup(true);}catch(Exception){cleanup=cleanup*10+3;}
        }
    }
}
