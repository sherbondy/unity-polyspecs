using System;
using System.Collections.Generic;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.Animations;
#endif

// Interrupt an attack during windup. Every rig has the same states.
// Only the priority of locomotion, guard, dodge and stun differs.
public sealed class CounterplayTrial : HallTrial
{
    public Animator[] fighters;
#if UNITY_EDITOR
    static AnimatorStateTransition Edge(AnimatorState from,AnimatorState to,string trigger,string name){
        var edge=from.AddTransition(to);
        edge.name=name;
        edge.hasExitTime=false;edge.hasFixedDuration=true;edge.duration=.5f;
        edge.AddCondition(AnimatorConditionMode.If,0,trigger);
        return edge;
    }
    public override void Prepare(string assets,Camera camera){
        var priority=new[]{TransitionInterruptionSource.None,TransitionInterruptionSource.Source,
            TransitionInterruptionSource.Source,TransitionInterruptionSource.Destination,
            TransitionInterruptionSource.SourceThenDestination,TransitionInterruptionSource.DestinationThenSource,
            TransitionInterruptionSource.None,TransitionInterruptionSource.Source};
        fighters=new Animator[priority.Length];
        string[] names={"Run","Windup","Guard","Dodge","Stun"};
        var poses=new AnimationClip[names.Length];
        for(int i=0;i<names.Length;i++){
            var clip=poses[i]=new AnimationClip{name=names[i],frameRate=60};
            clip.SetCurve("",typeof(Transform),"m_LocalPosition.x",AnimationCurve.Linear(0,4*i,1,4*i+1));
            AssetDatabase.CreateAsset(clip,assets+"/"+names[i]+".anim");
        }
        for(int i=0;i<fighters.Length;i++){
            var go=new GameObject("Fighter "+i);
            var root=AnimatorController.CreateAnimatorControllerAtPath(assets+"/Fighter"+i+".controller");
            var graph=root.layers[0].stateMachine;
            var states=new AnimatorState[names.Length];
            for(int step=0;step<names.Length;step++){
                states[step]=graph.AddState(names[step]);states[step].motion=poses[step];
            }
            graph.defaultState=states[0];
            foreach(string p in new[]{"Charge","Block","Counter","Hit"})
                root.AddParameter(p,AnimatorControllerParameterType.Trigger);
            if(i!=1&&i!=2)Edge(states[0],states[2],"Block","Cover");
            var action=Edge(states[0],states[1],"Charge","Draw");
            if(i==1||i==2)Edge(states[0],states[2],"Block","Cover");
            action.interruptionSource=priority[i];action.orderedInterruption=i!=2&&i!=4;
            Edge(states[1],states[3],"Counter","Evade");
            var stun=graph.AddAnyStateTransition(states[4]);
            stun.name="Hit";stun.hasExitTime=false;stun.hasFixedDuration=true;
            stun.duration=.5f;stun.canTransitionToSelf=false;
            stun.AddCondition(AnimatorConditionMode.If,0,"Hit");
            var animator=fighters[i]=go.AddComponent<Animator>();
            animator.applyRootMotion=false;
            animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            animator.runtimeAnimatorController=root;
        }
    }
#endif
    static int State(AnimatorStateInfo info){
        if(info.shortNameHash==0)return -1;
        if(info.IsName("Run"))return 0;
        if(info.IsName("Windup"))return 1;
        if(info.IsName("Guard"))return 2;
        if(info.IsName("Dodge"))return 3;
        if(info.IsName("Stun"))return 4;
        return -2;
    }
    readonly List<AnimatorClipInfo> clips=new List<AnimatorClipInfo>();
    void Weights(Animator a,bool next){
        if(next)a.GetNextAnimatorClipInfo(0,clips);
        else a.GetCurrentAnimatorClipInfo(0,clips);
        Add(clips.Count);
        Add(next?a.GetNextAnimatorClipInfoCount(0):a.GetCurrentAnimatorClipInfoCount(0));
        var array=next?a.GetNextAnimatorClipInfo(0):a.GetCurrentAnimatorClipInfo(0);
        Add(array.Length);
        foreach(var slot in array){
            var clip=slot.clip;
            Add(clip?clip.name=="Run"?1:clip.name=="Windup"?2:clip.name=="Guard"?3:clip.name=="Dodge"?4:clip.name=="Stun"?5:-1:0);
            Add(slot.weight);
        }
        float sum=0;
        foreach(var slot in clips)sum+=slot.weight;
        Add(sum);
    }
    void Advance(Animator a,float dt){
        a.Update(dt);
        var current=a.GetCurrentAnimatorStateInfo(0);
        var next=a.GetNextAnimatorStateInfo(0);
        bool fading=a.IsInTransition(0);
        Check(State(current)>=0);
        if(fading)Check(State(next)>=0);
        Add(State(current));Add(current.normalizedTime);
        Add(State(next));Add(next.normalizedTime);
        Add(fading);Add(a.transform.localPosition.x);
        Weights(a,false);Weights(a,true);
        var edge=a.GetAnimatorTransitionInfo(0);
        Add(edge.normalizedTime);Add(edge.anyState);Add(edge.duration);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            var a=fighters[phase];a.Rebind();
            Check(a.layerCount==1&&a.parameters.Length==4);
            a.ResetTrigger("Counter");a.ResetTrigger("Hit");
            a.Play("Base Layer.Run",0,0);a.Update(0);
            a.SetTrigger("Charge");
            Advance(a,.0625f);
            Advance(a,.125f);
            Check(a.IsInTransition(0));
            Check(State(a.GetNextAnimatorStateInfo(0))==1);
            if(phase!=3)a.SetTrigger("Block");
            if(phase==3||phase==4||phase==5)a.SetTrigger("Counter");
            if(phase==6)a.SetTrigger("Hit");
            Advance(a,.0625f);
            Advance(a,.125f);
            Advance(a,.125f);
            Advance(a,.125f);
            Advance(a,.125f);
            Advance(a,.0625f);
            if(phase==fighters.Length-1){Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
