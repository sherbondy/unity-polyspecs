using System;
using UnityEngine;

// A player-side client of Animator, independent of the game or IK package.
// Seek the same sampled poses in each runtime and vary goal weights
// independently. Report actual joint frames, including the unconstrained pose.
public sealed class AvatarTrial : PackageTrial
{
    public Animator player;
    [NonSerialized] int frame,passes;
    [NonSerialized] Vector3[] goals=new Vector3[4];

    static HumanBodyBones Link(int index,int joint)
    {
        if(index<2)return (HumanBodyBones)((int)HumanBodyBones.LeftUpperLeg+index+2*joint);
        return (HumanBodyBones)((int)HumanBodyBones.LeftUpperArm+(index-2)+2*joint);
    }
    void Rotation(Quaternion q){ Record(q.x);Record(q.y);Record(q.z);Record(q.w); }
    void Start()
    {
        Check(player!=null&&player.isHuman,"Avatar missing");
        observations=new float[8192];
        transform.SetPositionAndRotation(new Vector3(.13f,.3f,-.14f),Quaternion.AngleAxis(18,Vector3.up));
        player.speed=0;
    }
    void Update()
    {
        if(complete)return;
        if(frame==16)player.applyRootMotion=true;
        passes=0;
        player.Play("Base Layer.Measure",0,.035f+.008f*(frame/16));
    }
    void OnAnimatorIK(int layer)
    {
        if(complete)return;
        passes++;
        Check(layer==0,"IK layer");
        int phase=frame%16;
        Position(player.bodyPosition);Rotation(player.bodyRotation);
        Position(player.pivotPosition);Record(player.pivotWeight);
        for(int i=0;i<4;i++){
            var goal=(AvatarIKGoal)i;
            var hint=(AvatarIKHint)i;
            var p=player.GetIKPosition(goal);
            var q=player.GetIKRotation(goal);
            var h=player.GetIKHintPosition(hint);
            Position(p);Rotation(q);Position(h);
            var offset=new Vector3((i%2==0?-1:1)*.025f,i<2?.045f:.07f,i<2?.07f:.09f);
            p+=offset*player.humanScale;
            q=Quaternion.AngleAxis(i%2==0?18:-18,Vector3.forward)*q;
            h+=new Vector3(i%2==0?-.14f:.14f,.02f,.04f);
            goals[i]=p;
            var reach=phase==1||phase==3||phase==4||phase==10||phase==14?1f:
                phase==5||phase==9||phase==15?.5f:phase==11?.25f:0;
            var rotate=phase==2||phase==3?1f:phase==5||phase==13?.35f:0;
            var bend=phase==4?1f:phase==5||phase==12||phase==14||phase==15?.5f:0;
            player.SetIKPosition(goal,p);
            player.SetIKPositionWeight(goal,reach);
            player.SetIKRotation(goal,q);
            player.SetIKRotationWeight(goal,rotate);
            player.SetIKHintPosition(hint,h);
            player.SetIKHintPositionWeight(hint,bend);
            Check(Vector3.Distance(p,player.GetIKPosition(goal))<.0001f,"set/get goal");
            Check(Mathf.Abs(Quaternion.Dot(q,player.GetIKRotation(goal)))>.9999f,"set/get orientation");
            Check(Vector3.Distance(h,player.GetIKHintPosition(hint))<.0001f,"set/get hint");
            Check(Mathf.Abs(player.GetIKPositionWeight(goal)-reach)<.0001f&&
                Mathf.Abs(player.GetIKRotationWeight(goal)-rotate)<.0001f&&
                Mathf.Abs(player.GetIKHintPositionWeight(hint)-bend)<.0001f,"weight round trip");
        }
        player.SetLookAtWeight(phase==6?1f:phase==7?.5f:0,.35f,1,.75f,.5f);
        player.SetLookAtPosition(transform.position+new Vector3(frame<16?.5f:-.8f,1.7f,1.4f));
    }
    void LateUpdate()
    {
        if(complete)return;
        Check(passes==1,"one IK pass per Update");
        if(passes!=1){Finish();return;}
        for(int i=0;i<4;i++){
            for(int j=0;j<3;j++){
                var link=player.GetBoneTransform(Link(i,j));
                Position(link.position);Rotation(link.rotation);
                if(j==2)Record(Vector3.Distance(link.position,goals[i]));
            }
        }
        var head=player.GetBoneTransform(HumanBodyBones.Head);
        Position(head.position);Rotation(head.rotation);
        if(++frame==32)Finish();
    }
}
