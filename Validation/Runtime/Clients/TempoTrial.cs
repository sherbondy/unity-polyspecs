using System;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.Animations;
#endif

// Change clip speed and character speed independently. Measure both
// controller queries and the resulting local pose for each evaluation.
public sealed class TempoTrial : HallTrial
{
    public Animator actor;
#if UNITY_EDITOR
    public override void Prepare(string assets, Camera camera){
        var root=AnimatorController.CreateAnimatorControllerAtPath(assets+"/Tempo.controller");
        var graph=root.layers[0].stateMachine;
        root.AddParameter("Rate",AnimatorControllerParameterType.Float);
        for(int k=0;k<2;k++){
            string name=k==0?"Walk":"Dodge";
            var clip=new AnimationClip{name=name};
            clip.SetCurve("",typeof(Transform),"m_LocalPosition.x",AnimationCurve.Linear(0,k*4,2,k*4+2));
            AssetDatabase.CreateAsset(clip,assets+"/"+name+".anim");
            var state=graph.AddState(name);
            if(k==0)graph.defaultState=state;
            state.motion=clip;state.speed=k==0?.5f:2;
            state.speedParameter="Rate";state.speedParameterActive=true;
        }
        var body=GameObject.CreatePrimitive(PrimitiveType.Cube);
        DestroyImmediate(body.GetComponent<Collider>());
        body.GetComponent<Renderer>().sharedMaterial=Paint(assets+"/Tempo",Color.cyan);
        actor=body.AddComponent<Animator>();actor.applyRootMotion=false;
        actor.cullingMode=AnimatorCullingMode.AlwaysAnimate;
        actor.runtimeAnimatorController=root;
    }
#endif
    void Capture(AnimatorStateInfo info){
        Add(info.IsName("Walk"));Add(info.IsName("Dodge"));
        Add(info.speed);Add(info.speedMultiplier);Add(info.normalizedTime);
        Add(float.IsInfinity(info.length));Add(float.IsNaN(info.length));
        Add(float.IsFinite(info.length)?info.length:0);
    }
    void Step(float dt){
        actor.Update(dt);
        var current=actor.GetCurrentAnimatorStateInfo(0);
        Check(current.IsName("Walk")||current.IsName("Dodge"));
        Capture(current);
        Add(actor.IsInTransition(0));
        Capture(actor.GetNextAnimatorStateInfo(0));
        Add(actor.GetAnimatorTransitionInfo(0).normalizedTime);
        Add(actor.transform.localPosition.x);
        Add(actor.GetCurrentAnimatorClipInfoCount(0));Add(actor.GetNextAnimatorClipInfoCount(0));
        Add(actor.GetNextAnimatorClipInfo(0).Length);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            actor.Rebind();
            actor.speed=phase==1?.5f:phase==2?2:phase==3?0:1;
            float rate=phase==0?1:phase==3?1:phase==4?0:phase==5?-.5f:1.5f;
            actor.SetFloat("Rate",rate);
            actor.PlayInFixedTime("Base Layer.Walk",0,.25f);
            Step(0);Step(.125f);
            actor.CrossFadeInFixedTime("Base Layer.Dodge",.5f,0,.25f,0);
            for(int k=0;k<5;k++)Step(.125f);
            if(phase==5){Finish();return;}
            Mark();
        }catch(Exception e){Fail(e);}
    }
}
