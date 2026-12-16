using System;
using System.Linq;
using System.Collections.Generic;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        sealed partial class PreviewHuman
        {
            // A clip with Foot IK uses global up even when the Animator has
            // a moving parent. Sample the Avatar's response in root space.
            // The game pose, platform and controller scripts are never run.
            sealed class FootResponse
            {
                readonly Transform root,hip,knee,ankle;
                readonly float thigh,shin,stretch;
                readonly PoseTrack[] coefficients;
                readonly double[,] system=new double[6,9];
                readonly double[] features=new double[6];
                readonly int side;
                readonly HumanBodyReader reader;
                Vector3 sole,xGoal;
                Frame rest;

                public FootResponse(PreviewHuman preview,int leg,float[] times)
                {
                    side=leg;root=preview.root.transform;reader=preview.target;
                    var player=preview.player;
                    hip=player.GetBoneTransform(HumanBodyBones.LeftUpperLeg+leg);
                    knee=player.GetBoneTransform(HumanBodyBones.LeftLowerLeg+leg);
                    ankle=player.GetBoneTransform(HumanBodyBones.LeftFoot+leg);
                    if(!hip||!knee||!ankle)throw new InvalidOperationException("Foot IK needs an exposed hip, knee and ankle.");
                    thigh=Vector3.Distance(hip.position,knee.position);
                    shin=Vector3.Distance(ankle.position,knee.position);
                    stretch=player.avatar.humanDescription.legStretch;
                    coefficients=Enumerable.Range(0,6).Select(_=>new PoseTrack(times)).ToArray();
                }

                // A foot goal contains the projection of the sole offset
                // onto global up. Three orthogonal measurements solve for
                // that offset in the foot's own frame, on this Avatar.
                public void Measure(int axis)
                {
                    var goal=root.InverseTransformPoint(reader.goals[side]);
                    if(axis==0)xGoal=goal;
                    if(axis==1)sole=goal;
                    if(axis==2){
                        var delta=new Vector3(xGoal.x-goal.x,sole.y-(xGoal.y+goal.y)*.5f,goal.z-xGoal.z);
                        sole=Quaternion.Inverse(ankle.rotation)*root.rotation*delta;
                    }
                }

                readonly struct Frame
                {
                    public readonly Vector3 top,bottom,reach,pole;
                    public readonly Quaternion upper,lower;
                    public readonly float bend;
                    public Frame(FootResponse leg)
                    {
                        var inv=Quaternion.Inverse(leg.root.rotation);
                        var a=leg.hip.position;
                        var b=leg.knee.position;
                        var c=leg.ankle.position;
                        top=inv*(b-a).normalized;
                        bottom=inv*(c-b).normalized;
                        reach=inv*(c-a).normalized;
                        pole=Vector3.Cross(top,bottom).normalized;
                        upper=inv*leg.hip.rotation;
                        lower=inv*leg.knee.rotation;
                        bend=Mathf.Atan2(Vector3.Cross(top,bottom).magnitude,Vector3.Dot(top,bottom));
                    }
                    public bool Stable=>pole.sqrMagnitude>.99f&&reach.sqrMagnitude>.99f;
                }

                public void Begin()
                {
                    rest=new Frame(this);
                    Array.Clear(system,0,system.Length);
                }

                // Remove the shortest swing. The residual around the new
                // long axis belongs to Mecanim's twist distribution.
                static float Twist(Quaternion from,Quaternion to,Vector3 a,Vector3 b)
                {
                    var r=to*Quaternion.Inverse(Quaternion.FromToRotation(a,b)*from);
                    float s=r.x*b.x+r.y*b.y+r.z*b.z;
                    return 2*Mathf.Atan2(r.w<0?-s:s,Mathf.Abs(r.w));
                }

                void Features(Frame next)
                {
                    var axis=next.reach;
                    double x=Vector3.Dot(rest.pole,axis);
                    double y=Vector3.Dot(Vector3.Cross(rest.pole,rest.reach),axis);
                    double bend=next.bend-rest.bend;
                    features[0]=x;features[1]=y;features[2]=bend;
                    features[3]=bend*bend;features[4]=x*bend;features[5]=y*bend;
                }

                public void Observe()
                {
                    var next=new Frame(this);
                    if(!rest.Stable||!next.Stable)return;
                    var axis=next.reach;
                    var transported=Quaternion.FromToRotation(rest.reach,axis)*rest.pole;
                    var turn=new Vector3(
                        Twist(rest.upper,next.upper,rest.top,next.top),
                        Twist(rest.lower,next.lower,rest.bottom,next.bottom),
                        Mathf.Atan2(Vector3.Dot(axis,Vector3.Cross(transported,next.pole)),Vector3.Dot(transported,next.pole)));
                    Features(next);
                    for(int i=0;i<6;++i){
                        for(int j=0;j<6;++j)system[i,j]+=features[i]*features[j];
                        for(int j=0;j<3;++j)system[i,j+6]+=features[i]*turn[j];
                    }
                }

                public void Commit()
                {
                    // Positive regularization keeps the simultaneous least
                    // squares solves finite on straight or stationary legs.
                    for(int i=0;i<6;i++)system[i,i]+=1e-8;
                    for(int i=0;i<6;i++){
                        var d=system[i,i];
                        for(int j=i;j<9;j++)system[i,j]/=d;
                        for(int k=0;k<6;k++){
                            if(k==i)continue;
                            var scale=system[k,i];
                            for(int j=i;j<9;j++)system[k,j]-=scale*system[i,j];
                        }
                    }
                    for(int i=0;i<6;i++){
                        var p=new Vector3((float)system[i,6],(float)system[i,7],(float)system[i,8]);
                        coefficients[i].Add(p,Quaternion.identity);
                    }
                }

                // A few Avatars change roll abruptly when the ankle crosses
                // an alignment boundary. Check directions between the fit
                // samples. Only keep the measured residual near such poses.
                readonly JArray cuts=new JArray();
                readonly StringBuilder patch=new StringBuilder();
                string previous="";
                float lastTime=-1;
                public double Error()
                {
                    var next=new Frame(this);
                    if(!rest.Stable||!next.Stable)return 0;
                    Features(next);
                    double angle=Twist(rest.lower,next.lower,rest.bottom,next.bottom);
                    for(int i=0;i<6;++i)angle-=system[i,7]*features[i];
                    return Math.Atan2(Math.Sin(angle),Math.Cos(angle))*180/Math.PI;
                }

                // Printable six-bit words let the runtime index a single
                // cell directly, without decoding a clip-sized byte array.
                static char Digit(int word)=>(char)(45+(word&63));
                void Word(int offset,int word)
                {
                    patch[offset]=Digit(word>>6);
                    patch[offset+1]=Digit(word);
                }
                void Write(double error)
                {
                    int value=(int)Math.Round(error*100);
                    if(value>-2048&&value<2048){
                        patch.Append(Digit(value>>6)).Append(Digit(value));
                    }else{
                        patch.Append(Digit(32)).Append(Digit(0));
                        patch.Append(Digit(value>>12)).Append(Digit(value>>6)).Append(Digit(value));
                    }
                }
                void Tile(int x,int y,int size,Func<int,int,double> read)
                {
                    double a=read(x,y),b=read(x+size,y),c=read(x,y+size),d=read(x+size,y+size);
                    double low=Math.Min(Math.Min(a,b),Math.Min(c,d));
                    double high=Math.Max(Math.Max(a,b),Math.Max(c,d));
                    if(size>1){
                        int h=size/2;
                        double centre=read(x+h,y+h);
                        if(Math.Abs(centre-(a+b+c+d)*.25)>.035||high-low>.18){
                            int at=patch.Length;
                            patch.Append("/---");
                            Tile(x,y,h,read);
                            Tile(x+h,y,h,read);
                            Tile(x,y+h,h,read);
                            Tile(x+h,y+h,h,read);
                            int length=patch.Length-at;
                            patch[at+1]=Digit(length>>12);
                            Word(at+2,length);
                            return;
                        }
                    }
                    if(low>=-.015&&high<=.015){patch.Append('-');return;}
                    int start=patch.Length;
                    patch.Append(".-");
                    Write(a);Write(b);Write(c);Write(d);
                    patch[start+1]=Digit(patch.Length-start);
                }

                public void Refine(float time,Func<int,int,double> sample)
                {
                    // Four 15 degree tiles per axis cover +/- 30 degrees.
                    // An adaptive split gives a minimum span of 0.9375 degrees.
                    patch.Clear();
                    bool needed=false;
                    for(int x=-24;x<=24;x+=16){
                        for(int y=-24;y<=24;y+=16){
                            if(Math.Abs(sample(x,y))>.035){needed=true;break;}
                        }
                        if(needed)break;
                    }
                    if(needed){
                        for(int y=-32;y<32;y+=16)
                            for(int x=-32;x<32;x+=16)Tile(x,y,16,sample);
                    }
                    var value=patch.ToString();
                    if(value==previous){lastTime=time;return;}
                    if(lastTime>=0){
                        cuts.Add(lastTime);
                        cuts.Add(previous);
                        lastTime=-1;
                    }
                    cuts.Add(time);
                    cuts.Add(value);
                    previous=value;
                }

                public JObject Export(){
                    var result=new JObject{
                        {"upper",thigh},{"lower",shin},{"stretch",stretch},{"axis",V(sole)},
                        {"curves",new JArray(coefficients.Select(track=>track.Position(.0005f)))}
                    };
                    if(cuts.Count>0)result["roll"]=cuts;
                    return result;
                }
            }

            JArray GroundResponse(float[] times,float interval,float tail)
            {
                var origin=root.transform;
                void Reset(){
                    origin.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
                    for(int k=0;k<bones.Count;k++)bones[k].SetLocalPositionAndRotation(positions[k],rotations[k]);
                    player.Rebind();player.fireEvents=false;
                }
                var read=target.readGoals;
                try{
                    target.readGoals=true;
                    Reset();
                    var legs=new[]{new FootResponse(this,0,times),new FootResponse(this,1,times)};
                    var basis=new[]{Quaternion.Euler(0,0,90),Quaternion.identity,Quaternion.Euler(-90,0,0)};
                    for(int i=0;i<basis.Length;i++){
                        origin.SetPositionAndRotation(Vector3.zero,basis[i]);
                        target.sampled=false;
                        player.Update(0);
                        if(!target.sampled)throw new InvalidOperationException("Missing Foot IK calibration pose.");
                        foreach(var leg in legs)leg.Measure(i);
                    }
                    Reset();
                    var rotations=(from cone in new[]{20,40}
                                   from a in new[]{-cone,0,cone}
                                   from b in new[]{-cone,0,cone}
                                   where a!=0||b!=0
                                   select Quaternion.Euler(a,0,b)).ToArray();
                    var map=new Dictionary<int,Vector2>();
                    Vector3 p=default;
                    Quaternion q=default;
                    Vector2 Both(int x,int y){
                        int key=x+y*65;
                        if(!map.TryGetValue(key,out var val)){
                            var turn=Quaternion.Euler(x*(15f/16),0,y*(15f/16));
                            origin.SetPositionAndRotation(p,turn*q);
                            player.Update(0);
                            val=new Vector2((float)legs[0].Error(),(float)legs[1].Error());
                            map.Add(key,val);
                        }
                        return val;
                    }
                    Func<int,int,double> left=(x,y)=>Both(x,y).x,right=(x,y)=>Both(x,y).y;
                    // A second pass keeps auxiliary zero-time evaluations
                    // out of root motion, event and animation channels.
                    for(int i=0;i<times.Length;i++){
                        player.Update(i==0?0:i==times.Length-1?tail:interval);
                        p=origin.position;
                        q=origin.rotation;
                        foreach(var leg in legs)leg.Begin();
                        foreach(var r in rotations){
                            origin.SetPositionAndRotation(p,r*q);
                            player.Update(0);
                            foreach(var leg in legs)leg.Observe();
                        }
                        foreach(var leg in legs)leg.Commit();
                        map.Clear();
                        legs[0].Refine(times[i],left);
                        legs[1].Refine(times[i],right);
                        origin.SetPositionAndRotation(p,q);
                        player.Update(0);
                    }
                    return new JArray(legs.Select(leg=>leg.Export()));
                }finally{target.readGoals=read;}
            }
        }
    }
}
