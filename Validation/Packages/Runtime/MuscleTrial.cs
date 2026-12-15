using System;
using UnityEngine;

// Compare exported world transforms and HumanPose readback independently.
// The test drives new poses, never a re-sampling of a calibration sequence.
public sealed class MuscleTrial : MonoBehaviour
{
    public Animator player;
    [NonSerialized] public float[] observations=new float[8192];
    [NonSerialized] public string failure;
    [NonSerialized] public bool complete;
    [NonSerialized] public int checks, count;
    HumanPoseHandler handler;
    HumanPose input, output;
    int step;

    void Check(bool ok,string label)
    {
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=label;
    }
    void Record(float number)
    {
        if(float.IsNaN(number)||float.IsInfinity(number))failure="non-finite pose";
        observations[count++]=number;
    }
    void Position(Vector3 p){Record(p.x);Record(p.y);Record(p.z);}
    void Rotation(Quaternion q){Record(q.x);Record(q.y);Record(q.z);Record(q.w);}
    void Start()
    {
        var avatar=player.avatar;
        var desc=avatar.humanDescription;
        int muscles=HumanTrait.MuscleCount,bones=HumanTrait.BoneCount;
        Check(avatar.isValid&&avatar.isHuman&&player.isHuman&&player.hasTransformHierarchy,"avatar");
        Check(desc.human.Length>=HumanTrait.RequiredBoneCount&&desc.skeleton.Length>0,"skeleton");
        Check(HumanTrait.MuscleName.Length==muscles&&HumanTrait.BoneName.Length==bones,"names");
        int required=0,active=0;
        for(int i=0;i<bones;i++)
        {
            var t=player.GetBoneTransform((HumanBodyBones)i);
            if(HumanTrait.RequiredBone(i)){required++;Check(t!=null,"missing bone");}
            if(t!=null)active++;
        }
        Check(required==HumanTrait.RequiredBoneCount&&active>=required,"required bones");
        for(int i=0;i<muscles;i++)
        {
            int bone=HumanTrait.BoneFromMuscle(i);
            Check(HumanTrait.MuscleFromBone(bone,0)==i||HumanTrait.MuscleFromBone(bone,1)==i||
                HumanTrait.MuscleFromBone(bone,2)==i,"muscle mapping");
            Check(HumanTrait.GetMuscleDefaultMax(i)>HumanTrait.GetMuscleDefaultMin(i),"limits");
        }
        Record(muscles);Record(bones);Record(active);Record(player.humanScale);
        Record(player.leftFeetBottomHeight);Record(player.rightFeetBottomHeight);
        Record(desc.upperArmTwist);Record(desc.lowerLegTwist);Record(desc.human.Length);Record(desc.skeleton.Length);
        player.transform.SetPositionAndRotation(new Vector3(.12f,-.13f,.67f),Quaternion.Euler(11,32,5));
        handler=new HumanPoseHandler(avatar,player.transform);
        input.muscles=new float[muscles];
    }

    void LateUpdate()
    {
        if(complete||handler==null)return;
        input.bodyPosition=new Vector3(.07f*Mathf.Cos(.5f*step),.92f,.045f*Mathf.Sin(.3f*step));
        input.bodyRotation=Quaternion.Euler(step*2,step*8,-step);
        for(int j=0;j<input.muscles.Length;j++)
            input.muscles[j]=step==0?0f:Mathf.Sin(.57f*j+step*.73f)*Mathf.Cos(.29f*step+j*.21f)*.78f;
        handler.SetHumanPose(ref input);
        handler.GetHumanPose(ref output);
        Check(output.muscles.Length==HumanTrait.MuscleCount,"readback size");
        Check(output.ikGoalPositions.Length==4 && output.ikGoalRotations.Length==4,"goals");
        Position(output.bodyPosition);Rotation(output.bodyRotation);
        foreach(float muscle in output.muscles)Record(muscle);
        for(int i=0;i<4;i++){
            Position(output.ikGoalPositions[i]);Rotation(output.ikGoalRotations[i]);Rotation(output.internalIkGoalRotations[i]);
        }
        for(int j=0;j<HumanTrait.BoneCount;j++){
            var t=player.GetBoneTransform((HumanBodyBones)j);
            if(!t)continue;
            Position(t.position);Rotation(t.rotation);
        }
        if(++step==12){
            handler.Dispose();
            handler=null;
            complete=true;
        }
    }
    void OnDestroy(){handler?.Dispose();}
}
