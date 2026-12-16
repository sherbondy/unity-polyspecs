using System;
using UnityEngine;

// Change global up relative to the Animator each frame. None of the
// nonzero tilts use the exporter's calibration inclinations.
public sealed class SlopeTrial : PackageTrial
{
    public Animator player;
    [NonSerialized] int frame;
    const int Steps=24;
    void Start()
    {
        Check(player&&player.isHuman,"Avatar");
        player.speed=0;
    }
    void Update()
    {
        if(complete)return;
        int i=frame%Steps;
        float yaw=11*i-17;
        float pitch=i==0?0:(i*7)%35-17;
        float roll=i==0?0:(i*13)%37-18;
        transform.SetPositionAndRotation(new Vector3(.34f,i*.003f,-.52f),Quaternion.Euler(pitch,yaw,roll));
        float phase=(i*7%23)/24f;
        player.Play(frame<Steps?"Base Layer.Idle":"Base Layer.Stride",0,phase);
    }
    void LateUpdate()
    {
        if(complete)return;
        var state=player.GetCurrentAnimatorStateInfo(0);
        Check(state.IsName(frame<Steps?"Base Layer.Idle":"Base Layer.Stride"),"State");
        Record(state.normalizedTime);
        for(int i=0;i<6;i++){
            var t=player.GetBoneTransform(HumanBodyBones.LeftUpperLeg+i);
            Check(t!=null,"Missing leg");
            Position(t.position);
            var r=t.rotation;
            Record(r.x);Record(r.y);Record(r.z);Record(r.w);
        }
        if(++frame==Steps*2)Finish();
    }
}
