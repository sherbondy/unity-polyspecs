using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using Unity.Collections;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class EaselTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[9600];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public AnimationClip clip, legacy;
    public Light key;
    public float exposure = .375f;
    [DiscreteEvaluation] public int level = 6;
    public GameObject focus;
    GenericBinding lightBinding, exposureBinding, levelBinding, focusBinding;

    GenericBinding Find(UnityEngine.Object target, string field, bool reference)
    {
        bool ok = GenericBindingUtility.CreateGenericBinding(target,field,gameObject,reference,out var result);
        Note(ok);
        Check(ok,"Cannot create "+field);
        Note(result.typeID);Note(result.customTypeID);
        Note(result.isDiscrete);Note(result.isSerializeReference);Note(result.isObjectReference);
        Note(result.scriptEntityId==EntityId.None);
        Note((int)(result.propertyNameHash & 65535));
        Note((int)(result.propertyNameHash >> 16));
        Note((int)(result.transformPathHash & 65535));
        Note((int)(result.transformPathHash >> 16));
        return result;
    }

    void Inspect()
    {
        var all=GenericBindingUtility.GetAnimatableBindings(gameObject,gameObject);
        int fields=0;
        foreach(var b in all)if(b.typeID==exposureBinding.typeID&&b.propertyNameHash==exposureBinding.propertyNameHash)fields++;
        Note(all.Length);Note(fields);Check(fields>0,"Script missing from animatable properties");
        var lights=GenericBindingUtility.GetAnimatableBindings(key.gameObject,gameObject);
        int count=0;
        foreach(var b in lights)if(b.typeID==lightBinding.typeID&&b.propertyNameHash==lightBinding.propertyNameHash)count++;
        Note(lights.Length);Note(count);Check(count>0,"Missing light intensity");
        var local=GenericBindingUtility.GetAnimatableBindings(key.gameObject,key.gameObject);
        var active=Find(key.gameObject,"m_IsActive",false);
        Note(local.Length);
        Note(lights[0].typeID);Note(lights[0].propertyNameHash==active.propertyNameHash);
        Note(lights[0].transformPathHash==active.transformPathHash);
        Check(lights.Length==local.Length+1&&lights[0].typeID==active.typeID&&
              lights[0].propertyNameHash==active.propertyNameHash&&
              lights[0].transformPathHash==active.transformPathHash,"Child activation");
        for(int i=0;i<local.Length;i++){
            Note(local[i].typeID);Note(local[i].customTypeID);
            Note((int)(local[i].propertyNameHash & 65535));Note((int)(local[i].propertyNameHash >> 16));
            Note(local[i].transformPathHash==0);
            Note(local[i].propertyNameHash==lights[i+1].propertyNameHash);
        }
        int curves=0;
        foreach(var b in GenericBindingUtility.GetCurveBindings(clip)){
            Note(b.typeID);Note(b.isObjectReference);Note(b.customTypeID);
            Note(b.transformPathHash==lightBinding.transformPathHash);
            Note(b.propertyNameHash==lightBinding.propertyNameHash);
            Note(b.propertyNameHash==exposureBinding.propertyNameHash);
            curves++;
        }
        Note(curves);
        clip.SampleAnimation(gameObject,.25f);
        Note(key.intensity);Note(exposure);
        Check(Mathf.Abs(key.intensity-.25f)<.00001f&&Mathf.Abs(exposure-.75f)<.00001f,"Sampled player clip");
        ObserveLegacy(legacy);
        var dynamicClip=new AnimationClip {legacy=true};
        dynamicClip.SetCurve("Rig",typeof(Light),"m_Intensity",AnimationCurve.Linear(0,0,1,.75f));
        ObserveLegacy(dynamicClip);
        dynamicClip.SetCurve("Rig",typeof(Light),"m_Intensity",AnimationCurve.Linear(0,1,1,0));
        ObserveLegacy(dynamicClip);
        dynamicClip.ClearCurves();
        Note(GenericBindingUtility.GetCurveBindings(dynamicClip).Length);
        Destroy(dynamicClip);
        Toggle(active);
    }

    void ObserveLegacy(AnimationClip animation)
    {
        var channels=GenericBindingUtility.GetCurveBindings(animation);
        Note(channels.Length);Note(animation.legacy);
        foreach(var b in channels){
            Note(b.typeID);Note(b.customTypeID);Note(b.isObjectReference);
            Note(b.transformPathHash==lightBinding.transformPathHash);
            Note(b.propertyNameHash==lightBinding.propertyNameHash);
        }
        Check(channels.Length==1&&channels[0].typeID==lightBinding.typeID&&
              channels[0].transformPathHash==lightBinding.transformPathHash&&
              channels[0].propertyNameHash==lightBinding.propertyNameHash,"Legacy intensity binding");
        animation.SampleAnimation(gameObject,.5f);
        Note(key.intensity);
    }

    void Toggle(GenericBinding active)
    {
        using var keys=new NativeArray<GenericBinding>(new []{active},Allocator.Temp);
        GenericBindingUtility.BindProperties(gameObject,keys,out var real,out var discrete,out var refs,Allocator.Temp);
        try{
            using var numbers=new NativeArray<float>(1,Allocator.Temp);
            GenericBindingUtility.GetValues(real,numbers);
            Note(numbers[0]);Note(key.gameObject.activeSelf);
            numbers.CopyFrom(new float[]{0});
            GenericBindingUtility.SetValues(real,numbers);
            Note(key.gameObject.activeSelf);
            Check(!key.gameObject.activeSelf,"Deactivate child");
            numbers.CopyFrom(new float[]{1});
            GenericBindingUtility.SetValues(real,numbers);
            Note(key.gameObject.activeSelf);
            Check(key.gameObject.activeSelf,"Reactivate child");
        }finally{
            GenericBindingUtility.UnbindProperties(real);
            GenericBindingUtility.UnbindProperties(discrete);
            GenericBindingUtility.UnbindProperties(refs);
            real.Dispose();discrete.Dispose();refs.Dispose();
        }
    }

    void Bound(bool indexed)
    {
        using var keys=new NativeArray<GenericBinding>(new []{lightBinding,levelBinding,exposureBinding,focusBinding},Allocator.Temp);
        GenericBindingUtility.BindProperties(gameObject,keys,out var real,out var discrete,out var refs,Allocator.Temp);
        try{
            Note(real.Length);Note(discrete.Length);Note(refs.Length);
            Check(real.Length==3&&discrete.Length==1&&refs.Length==1,"Unexpected binding groups");
            if(real.Length!=3||discrete.Length!=1||refs.Length!=1)return;
            Note(real[2]==BoundProperty.Null);
            Check(real[2]==BoundProperty.Null,"Unexpected third float channel");
            var a=real[0];var b=real[1];
            Note(a!=BoundProperty.Null);Note(b!=BoundProperty.Null);
            Note(a!=b);Note(a.Equals(real[0]));Note(a.CompareTo(real[0]));
            Note(a.GetHashCode()==real[0].GetHashCode());
            Note(a.version==real[0].version);Note(a.index!=b.index);
            using var numbers=new NativeArray<float>(new[]{7f,8f,9f},Allocator.Temp);
            using var permutation=new NativeArray<int>(new[]{2,0,1},Allocator.Temp);
            using var single=new NativeArray<int>(new[]{0},Allocator.Temp);
            // The final entry is a sentinel for the unused float slot.
            using var scalar=new NativeArray<float>(new[]{.56f,.29f,-7f},Allocator.Temp);
            using var flags=new NativeArray<int>(new[]{4},Allocator.Temp);
            using var entities=new NativeArray<EntityId>(new[]{key.gameObject.GetEntityId()},Allocator.Temp);
            if(indexed){
                GenericBindingUtility.SetValues(real,permutation,numbers);
                GenericBindingUtility.GetValues(real,scalar);
                Note(scalar[0]); Note(scalar[1]);
                GenericBindingUtility.SetValues(discrete,single,flags);
                GenericBindingUtility.SetValues(refs,single,entities);
                key.intensity=2.5f; exposure=4.5f;
                GenericBindingUtility.GetValues(real,permutation,numbers);
                Note(numbers[0]);Note(numbers[1]);Note(numbers[2]);
                level=37;focus=gameObject;
                GenericBindingUtility.GetValues(discrete,single,flags);
                GenericBindingUtility.GetValues(refs,single,entities);
            }else{
                GenericBindingUtility.SetValues(real,scalar);
                GenericBindingUtility.SetValues(discrete,flags);
                GenericBindingUtility.SetValues(refs,entities);
                Note(key.intensity);Note(exposure);Note(level);Note(focus==key.gameObject);
                key.intensity=.7f;exposure=1.6f;level=31;focus=gameObject;
                GenericBindingUtility.GetValues(real,scalar);
                GenericBindingUtility.GetValues(discrete,flags);
                GenericBindingUtility.GetValues(refs,entities);
                Note(scalar[0]);Note(scalar[1]);
            }
            Note(scalar[2]);
            Check(scalar[2]==-7f,"Null handle overwrote destination");
            Note(flags[0]);Note(entities[0]==gameObject.GetEntityId());
        }finally{
            GenericBindingUtility.UnbindProperties(real);
            GenericBindingUtility.UnbindProperties(discrete);
            GenericBindingUtility.UnbindProperties(refs);
            real.Dispose();discrete.Dispose();refs.Dispose();
        }
    }

    void Update()
    {
        if(complete)return;
        switch(stage)
        {
            case 0:
                lightBinding=Find(key,"m_Intensity",false);
                exposureBinding=Find(this,"exposure",false);
                levelBinding=Find(this,"level",false);
                focusBinding=Find(this,"focus",true);
                break;
            case 1:
                Inspect();
                break;
            case 2:
                Bound(false);
                break;
            case 3:
                Bound(true);
                break;
            case 4:
                bool rejected=false;
                try { GenericBindingUtility.CreateGenericBinding(transform,"m_LocalPosition.x",gameObject,false,out _); }
                catch(ArgumentException) { rejected=true; }
                Note(rejected);
                Note(exposure);Note(level);Note(focus==gameObject);Note(key.intensity);
                break;
        }
        End();
        complete=stage==sections.Length;
    }
}
