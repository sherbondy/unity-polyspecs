using System;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
#endif

// Static editor flags affect precomputation. Compare the visible player
// state on the scene instance, on a copy and after a runtime write.
public sealed class PropertiesTrial : HallTrial
{
    public GameObject[] sources;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        StaticEditorFlags[] flags={0,StaticEditorFlags.BatchingStatic,StaticEditorFlags.ContributeGI,
            StaticEditorFlags.OccludeeStatic,StaticEditorFlags.OccluderStatic,StaticEditorFlags.ReflectionProbeStatic,
            (StaticEditorFlags)(-1)};
        sources=new GameObject[flags.Length];
        for(int i=0;i<flags.Length;i++){
            var item=sources[i]=new GameObject("Token"+i);
            item.layer=8+i;
            GameObjectUtility.SetStaticEditorFlags(item,flags[i]);
        }
    }
#endif
    void Start(){
        try{
            for(int i=0;i<sources.Length;i++){
                var item=sources[i];
                Check(item.layer==8+i);
                Add(item.layer);Add(item.isStatic);
                var clone=Instantiate(item);
                Check(clone.layer==item.layer);
                Add(clone.isStatic);
                clone.isStatic=true;
                Add(clone.isStatic);Add(item.isStatic);
                clone.isStatic=false;
                Add(clone.isStatic);Add(item.isStatic);
                Destroy(clone);
                Mark();
            }
            var created=new GameObject("Bonus");
            Add(created.isStatic);
            created.isStatic=true;
            Add(created.isStatic);Add(Instantiate(created).isStatic);
            Check(created.activeSelf);
            Finish();
        }catch(Exception error){Fail(error);}
    }
}
