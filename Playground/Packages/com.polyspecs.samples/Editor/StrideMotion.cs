using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.Animations;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        // One original Humanoid muscle clip. The foot goals are relative to
        // the moving body, so each foot stays on the track for half a cycle.
        static AnimatorController StrideController()
        {
            var clip=new AnimationClip{name="Stride",frameRate=60};
            var keys=new List<EditorCurveBinding>();
            var curves=new List<AnimationCurve>();
            void Sample(string channel,Func<float,float> value){
                var samples=new Keyframe[31];
                for(int i=0;i<=30;i++){
                    float t=i/30f;
                    const float step=.0005f;
                    float slope=(value(t+step)-value(t-step))/(step*2);
                    samples[i]=new Keyframe(t,value(t),slope,slope);
                }
                keys.Add(EditorCurveBinding.FloatCurve("",typeof(Animator),channel));
                curves.Add(new AnimationCurve(samples));
            }
            const float turn=2*Mathf.PI;
            Sample("RootT.x",t=>0);Sample("RootT.y",t=>1);Sample("RootT.z",t=>t*StrideSync.Pace);
            Sample("RootQ.x",t=>0);Sample("RootQ.y",t=>0);Sample("RootQ.z",t=>0);Sample("RootQ.w",t=>1);
            Sample("Spine Front-Back",t=>.09f);
            Sample("Chest Twist Left-Right",t=>.13f*Mathf.Cos(turn*t));
            Sample("Head Turn Left-Right",t=>-.072f*Mathf.Cos(turn*t));
            // For these T poses the inverse goal-to-ankle rotation keeps
            // the sole parallel to the lane. Its pivot is at floor height.
            var rot=Quaternion.Euler(0,90,270);
            foreach(string side in new[]{"Left","Right"}){
                float sign=side=="Left"?-1:1;
                float Phase(float t)=>Mathf.Repeat(t+(sign<0?0:.5f),1);
                float Swing(float t)=>Mathf.Clamp01(2*Phase(t)-1);
                float Lift(float t)=>Mathf.Pow(Mathf.Sin(Mathf.PI*Swing(t)),2);
                Sample(side+"FootT.x",t=>sign*.105f);
                Sample(side+"FootT.y",t=>-1+.115f*Lift(t));
                Sample(side+"FootT.z",t=>StrideSync.Pace*(.25f-Phase(t)+Mathf.SmoothStep(0,1,Swing(t))));
                Sample(side+"FootQ.x",t=>rot.x);Sample(side+"FootQ.y",t=>rot.y);
                Sample(side+"FootQ.z",t=>rot.z);Sample(side+"FootQ.w",t=>rot.w);
                Sample(side+" Upper Leg Front-Back",t=>.22f*Mathf.Cos(turn*Phase(t)));
                Sample(side+" Lower Leg Stretch",t=>.56f-.35f*Lift(t));
                Sample(side+" Arm Down-Up",t=>-.36f);
                Sample(side+" Arm Front-Back",t=>-.30f*Mathf.Cos(turn*Phase(t)));
                Sample(side+" Forearm Stretch",t=>-.14f);
            }
            AnimationUtility.SetEditorCurves(clip,keys.ToArray(),curves.ToArray());
            var settings=AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime=true;
            AnimationUtility.SetAnimationClipSettings(clip,settings);
            AssetDatabase.CreateAsset(clip,dir+"/Stride.anim");
            var controller=AnimatorController.CreateAnimatorControllerAtPath(dir+"/Walkers.controller");
            var machine=controller.layers[0].stateMachine;
            var state=machine.AddState("Stride");
            state.motion=clip;state.iKOnFeet=true;machine.defaultState=state;
            return controller;
        }

        static Animator Walker(Transform parent,AnimatorController controller,bool tall,float y,float z)
        {
            string name=tall?"Amber":"Mint";
            var root=new GameObject(name+" walker").transform;
            var joints=new Dictionary<string,Transform>();
            var mapping=new List<HumanBone>();
            Transform Bone(string human,Transform anchor,float x,float h,float d=0){
                var node=Group(name+" "+human,anchor,x,h,d);
                mapping.Add(new HumanBone{boneName=node.name,humanName=human,limit=new HumanLimit{useDefaultValues=true}});
                joints.Add(human,node);
                return node;
            }
            float stride=tall?1.10f:.88f,body=tall?1.03f:.94f,span=tall?1.04f:.93f;
            var hips=Bone("Hips",root,0,.159f+.841f*stride);
            var spine=Bone("Spine",hips,0,.16f*body);
            var chest=Bone("Chest",spine,0,.21f*body);
            var neck=Bone("Neck",chest,0,.15f*body);
            Bone("Head",neck,0,.155f*body);
            foreach(string side in new[]{"Left","Right"}){
                float sign=side=="Left"?-1:1;
                var shoulder=Bone(side+"Shoulder",chest,sign*.08f,.11f);
                var arm=Bone(side+"UpperArm",shoulder,sign*.119f,0);
                var forearm=Bone(side+"LowerArm",arm,sign*.299f*span,0);
                Bone(side+"Hand",forearm,sign*.252f*span,0);
                var thigh=Bone(side+"UpperLeg",hips,sign*.113f,-.069f);
                var shin=Bone(side+"LowerLeg",thigh,0,-.44f*stride,.012f);
                var foot=Bone(side+"Foot",shin,0,-.401f*stride,-.012f);
                Bone(side+"Toes",foot,0,-.05f,.125f);
            }
            var avatar=AvatarBuilder.BuildHumanAvatar(root.gameObject,new HumanDescription{
                human=mapping.ToArray(),skeleton=root.GetComponentsInChildren<Transform>().Select(t=>
                    new SkeletonBone{name=t.name,position=t.localPosition,rotation=t.localRotation,scale=t.localScale}).ToArray(),
                upperArmTwist=.5f,lowerArmTwist=.5f,upperLegTwist=.5f,lowerLegTwist=.5f,armStretch=.05f,legStretch=.05f});
            if(!avatar||!avatar.isValid||!avatar.isHuman)throw new InvalidOperationException("Invalid walker skeleton");
            avatar.name=name+" rig";AssetDatabase.CreateAsset(avatar,dir+"/"+avatar.name+".asset");
            StrideShell(root,joints,name,tall);
            root.SetParent(parent,false);
            root.localPosition=new Vector3(StrideSync.StartX,y,z);
            root.localRotation=Quaternion.AngleAxis(90,Vector3.up);
            root.localScale=Vector3.one*.246f;
            var animator=root.gameObject.AddComponent<Animator>();
            animator.avatar=avatar;animator.applyRootMotion=true;
            animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            animator.runtimeAnimatorController=controller;
            if(!tall)root.gameObject.AddComponent<StrideDriver>().motor=animator;
            return animator;
        }
    }
}
