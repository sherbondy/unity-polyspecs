using System;
using System.Collections.Generic;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.Animations;
#endif

// Equip a faster weapon on only one character while both are already mid-swing.
// Reuse the same override controller for a charged attack, then restore the clips.
public sealed class LoadoutTrial : HallTrial
{
    public Animator owner,other;
    public AnimationClip stand,swing,knife,hammer;
    public RuntimeAnimatorController master;
#if UNITY_EDITOR
    static AnimationClip Clip(string assets,string name,float from,float to,float time){
        var clip=new AnimationClip{name=name,frameRate=60};
        clip.SetCurve("Tool",typeof(Transform),"m_LocalPosition.y",AnimationCurve.Linear(0,from,time,to));
        AssetDatabase.CreateAsset(clip,assets+"/"+name+".anim");
        return clip;
    }
    public override void Prepare(string assets,Camera camera){
        var root=AnimatorController.CreateAnimatorControllerAtPath(assets+"/Combat.controller");
        master=root;
        stand=Clip(assets,"Neutral",.25f,.75f,2);
        swing=Clip(assets,"Swipe",1,2,1);
        knife=Clip(assets,"Quick",2,3,.5f);
        hammer=Clip(assets,"Heavy",3,4,1.5f);
        var graph=root.layers[0].stateMachine;
        var idle=graph.AddState("Rest");
        var active=graph.AddState("Swing");
        idle.motion=stand;active.motion=swing;
        active.tag="Attack";idle.tag="Still";graph.defaultState=idle;
        root.AddParameter("Mode",AnimatorControllerParameterType.Int);
        root.AddParameter("Ready",AnimatorControllerParameterType.Bool);
        root.AddParameter("Push",AnimatorControllerParameterType.Float);
        for(int i=0;i<2;i++){
            var go=new GameObject(i==0?"Leader":"Escort");
            go.transform.position=new Vector3(i*3-1.5f,-1.25f,0);
            var tool=GameObject.CreatePrimitive(PrimitiveType.Cube);
            tool.name="Tool";tool.transform.SetParent(go.transform,false);
            tool.transform.localScale=new Vector3(.2f,.45f,.1f);
            DestroyImmediate(tool.GetComponent<Collider>());
            tool.GetComponent<Renderer>().sharedMaterial=Paint(assets+"/Weapon"+i,i==0?Color.cyan:Color.yellow);
            var a=go.AddComponent<Animator>();
            a.applyRootMotion=false;
            a.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            a.runtimeAnimatorController=root;
            if(i==0)owner=a;else other=a;
        }
    }
#endif
    readonly List<KeyValuePair<AnimationClip,AnimationClip>> changes=new List<KeyValuePair<AnimationClip,AnimationClip>>();
    AnimatorOverrideController loadout;
    int Id(AnimationClip clip){
        if(!clip)return 0;
        if(clip==stand)return 1;
        if(clip==swing)return 2;
        if(clip==knife)return 3;
        return clip==hammer?4:-1;
    }
    void Map(){
        loadout.GetOverrides(changes);
        Check(changes.Count==2&&changes.Count==loadout.overridesCount);
        int equipment=-1,rest=-1;
        foreach(var pair in changes){
            if(pair.Key==swing)equipment=Id(pair.Value);
            if(pair.Key==stand)rest=Id(pair.Value);
        }
        Check(equipment>=0&&rest>=0);
        Add(equipment);Add(rest);
        Add(Id(loadout[swing]));Add(Id(loadout["Neutral"]));
        Add(loadout.runtimeAnimatorController==master);
    }
    void Capture(Animator a,float dt){
        a.Update(dt);
        var state=a.GetCurrentAnimatorStateInfo(0);
        Add(state.shortNameHash==Animator.StringToHash("Swing"));
        Add(state.fullPathHash==Animator.StringToHash("Base Layer.Swing"));
        Add(state.tagHash==Animator.StringToHash("Attack"));
        Add(state.normalizedTime);Add(state.length);
        Add(a.transform.GetChild(0).localPosition.y);
        Add(a.GetInteger("Mode"));Add(a.GetBool("Ready"));Add(a.GetFloat("Push"));
        Add(a.runtimeAnimatorController==master);Add(a.IsInTransition(0));
        var clips=a.GetCurrentAnimatorClipInfo(0);
        Add(clips.Length);
        float id=0,w=0;
        foreach(var c in clips){id+=Id(c.clip)*c.weight;w+=c.weight;}
        Add(id);Add(w);
    }
    void Begin(Animator a){
        a.Rebind();
        a.fireEvents=false;a.writeDefaultValuesOnDisable=true;
        a.updateMode=AnimatorUpdateMode.Normal;a.speed=.75f;
        int found=0;
        foreach(var p in a.parameters){
            if(p.type==AnimatorControllerParameterType.Int&&p.nameHash==Animator.StringToHash("Mode"))found++;
        }
        Check(found==1&&a.layerCount==1&&a.parameterCount==3);
        a.SetBool("Ready",true);
        a.SetFloat("Push",.625f);
        a.SetInteger(Animator.StringToHash("Mode"),2);
        a.Play("Base Layer.Swing",0,.25f);
        Capture(a,0);
        Check(a.GetInteger("Mode")==2&&a.GetBool("Ready"));
    }
    void Swap(AnimationClip newSwing,AnimationClip newIdle){
        loadout.GetOverrides(changes);
        for(int i=0;i<changes.Count;i++){
            var key=changes[i].Key;
            changes[i]=new KeyValuePair<AnimationClip,AnimationClip>(key,key==swing?newSwing:newIdle);
        }
        loadout.ApplyOverrides(changes);
        Map();
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0){
                Begin(owner);Begin(other);
                loadout=new AnimatorOverrideController(master);
                Map();
                loadout["Swipe"]=knife;
                owner.runtimeAnimatorController=loadout;
                Map();
                Check(owner.runtimeAnimatorController==loadout&&other.runtimeAnimatorController==master);
            }
            if(phase==1)Swap(hammer,knife);
            if(phase==2){
                owner.CrossFadeInFixedTime("Base Layer.Rest",.25f,0,.125f,0);
                Capture(owner,.0625f);
                Swap(knife,hammer);
            }
            if(phase==3){
                Capture(owner,.25f);
                Swap(null,null);
                owner.Play("Base Layer.Swing",0,.25f);
            }
            if(phase==4){
                owner.runtimeAnimatorController=master;
                owner.WriteDefaultValues();
                Add(owner.transform.GetChild(0).localPosition.y);
            }
            Capture(owner,0);
            Capture(owner,.0625f);
            Capture(other,.0625f);
            Check(other.runtimeAnimatorController==master&&other.GetInteger("Mode")==2);
            if(phase==4){Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
