using RootMotion.FinalIK;
using UnityEngine;

// A continuous two-leg solve with rotating targets, toe contacts and
// changing LOD. A separate prop exercises off-centre rigidbody feedback.
public sealed class GaitTrial : PackageTrial
{
    public Collider prop;
    public Transform marker;
    readonly IKSolverVR.Leg[] legs={new IKSolverVR.Leg(),new IKSolverVR.Leg()};
    readonly Vector3[] positions=new Vector3[5],result=new Vector3[5];
    readonly Quaternion[] rotations=new Quaternion[5],turns=new Quaternion[5];
    HitReaction.HitPointBone reaction;
    int frame;
    void Start(){
        for(int i=0;i<rotations.Length;i++)rotations[i]=Quaternion.identity;
        prop.attachedRigidbody.centerOfMass=new Vector3(.012f,-.021f,.04f);
        reaction=new HitReaction.HitPointBone{
            collider=prop,aroundCenterOfMass=AnimationCurve.Linear(0,0,.25f,17),
            boneLinks=new[]{new HitReaction.HitPointBone.BoneLink{bone=marker,weight=.82f}}
        };
        reaction.Apply(null,0);
    }
    void Solve(int side,float t){
        var solver=legs[side];
        bool toes=side==0;
        float phase=t+(toes?0:Mathf.PI);
        float lift=Mathf.Max(0,Mathf.Sin(phase));
        positions[0]=new Vector3(0,.78f,1.45f);
        positions[1]=positions[0]+new Vector3(toes?-.11f:.11f,0,0);
        positions[2]=positions[1]+new Vector3(0,-.35f,.087f);
        positions[3]=positions[2]+new Vector3(0,-.34f,-.087f);
        positions[4]=positions[3]+new Vector3(0,-.06f,.13f);
        int end=toes?4:3;
        solver.Read(positions,rotations,false,false,false,toes,true,0,1);
        solver.SetLOD(frame>=12&&frame<24?1:0);
        solver.positionWeight=.92f;
        solver.rotationWeight=.75f;
        solver.IKPosition=positions[end]+new Vector3(.023f*Mathf.Sin(phase),.075f*lift,.096f*Mathf.Cos(phase));
        solver.IKRotation=Quaternion.Euler(-8*lift,7*Mathf.Cos(phase),3*lift);
        solver.swivelOffset=10*Mathf.Sin(phase);
        solver.footPositionOffset=new Vector3(0,.006f*lift,0);
        solver.PreSolve(1);
        solver.ApplyOffsets(1);
        solver.Solve(false);
        var p=result;var r=turns;
        solver.Write(ref p,ref r);
        Check(solver.hasToes==toes&&solver.bones.Length==end,"chain shape");
        Check(Vector3.Distance(p[end],solver.IKPosition)<.055f,"foot follows target");
        for(int j=1;j<=end;j++){
            Position(p[j]);Position(r[j]*Vector3.forward);Position(r[j]*Vector3.up);
            if(j>1)Check(Mathf.Abs(Vector3.Distance(p[j],p[j-1])-Vector3.Distance(positions[j],positions[j-1]))<.0001f,"segment length");
        }
        if(frame==0)solver.Visualize(toes?Color.blue:Color.green);
        solver.ResetOffsets();
        Check(solver.footPositionOffset==Vector3.zero,"reset offsets");
    }
    void LateUpdate(){
        if(complete)return;
        try{
            float t=frame*Mathf.PI/18;
            Solve(0,t);Solve(1,t);
            var body=prop.attachedRigidbody;
            if(frame==12){
                body.useGravity=false;
                body.isKinematic=false;
            }
            if(frame==24)body.ResetCenterOfMass();
            Position(body.centerOfMass);Position(body.worldCenterOfMass);
            Check(body.automaticCenterOfMass==(frame>=24),"mass mode");
            if(frame%12==0)reaction.Hit(new Vector3(1,.5f,-.4f),prop.transform.position+
                new Vector3(.08f,.07f*Mathf.Cos(t),-.04f));
            marker.rotation=Quaternion.identity;
            reaction.Apply(null,.75f);
            Position(marker.up);Position(marker.forward);Record(reaction.inProgress?1:0);
            if(++frame==36)Finish();
        }catch(System.Exception e){failure=e.Message;complete=true;}
    }
}
