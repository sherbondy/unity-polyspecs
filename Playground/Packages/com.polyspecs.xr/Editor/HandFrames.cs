using UnityEngine;
namespace PolySpecs.XR.Editor
{
    // Positions in metres, +Z along the fingers, +Y out of the back of the
    // hand. Mirror X to get the other hand. These points are also the bind
    // skeleton of the optional original PolySpecs mesh.
    internal static class HandFrames
    {
        static readonly Vector3[] knuckles={
            new Vector3(.026f,-.002f,.092f),new Vector3(.004f,0,.096f),
            new Vector3(-.016f,-.002f,.090f),new Vector3(-.035f,-.005f,.079f)
        };
        static readonly Vector3[] lengths={
            new Vector3(.040f,.024f,.021f),new Vector3(.043f,.027f,.022f),
            new Vector3(.040f,.025f,.021f),new Vector3(.033f,.020f,.018f)
        };
        static readonly float[] spread={9,1,-7,-16};
        static readonly float[] bend={75,161,218},opposition={38,100,142};
        internal static void Sample(Pose[] frame, bool left, Fingers curled=Fingers.None, float pinch=0)
        {
            int sign=left?1:-1;
            void Place(int i,Vector3 p)=>frame[i].position=new Vector3(p.x*sign,p.y,p.z);
            Place(0,Vector3.zero);
            for(int f=0;f<4;f++){
                var p=knuckles[f];
                int j=7+5*f;
                bool fist=(curled&(Fingers)(2<<f))!=0;
                Place(j,p);
                for(int k=0;k<3;k++){
                    float angle=fist?bend[k]:0;
                    float fan=fist?.15f*spread[f]:spread[f];
                    if(f==0){angle=Mathf.Lerp(angle,opposition[k],pinch);fan=Mathf.Lerp(fan,4,pinch);}
                    p+=Quaternion.Euler(angle,fan,0)*Vector3.forward*lengths[f][k];
                    Place(j+1+k,p);
                }
            }
            // Pinching moves both digits. Keep the thumb web attached
            // and interpolate towards the bent index tip, never the ray.
            bool folded=(curled&Fingers.Thumb)!=0;
            var tip=frame[10].position;
            tip.x*=sign;
            Place(2,new Vector3(.029f,-.013f,.030f));
            Place(3,Vector3.Lerp(folded?new Vector3(.030f,-.046f,.050f):new Vector3(.053f,-.021f,.053f),
                new Vector3(.052f,-.038f,.051f),pinch));
            Place(4,Vector3.Lerp(folded?new Vector3(.006f,-.054f,.071f):new Vector3(.070f,-.022f,.081f),
                Vector3.Lerp(new Vector3(.053f,-.049f,.061f),tip,.45f),pinch));
            Place(5,Vector3.Lerp(folded?new Vector3(-.018f,-.046f,.075f):new Vector3(.083f,-.021f,.103f),tip,pinch));
            Solve(frame,left);
        }

        // Same geometric reconstruction as polyHandPose in tracking.js.
        // The simulator always has all 21 points before its loss mask.
        internal static void Solve(Pose[] frame,bool left)
        {
            int sign=left?1:-1;
            Vector3 P(int id)=>frame[id].position;
            var wrist=P(0);
            var middle=P(12)*.7f+(P(7)+P(22))*.15f;
            var axis=middle-wrist;
            var span=sign*(P(7)-P(17));
            var root=Quaternion.LookRotation(axis,Vector3.Cross(axis,span));
            frame[0].rotation=root;
            frame[1]=new Pose((wrist+middle)*.5f,root);
            var right=root*Vector3.right;
            var up=root*Vector3.up;
            var depth=axis.magnitude;
            for(int finger=0;finger<5;finger++){
                int k=finger*5+2;
                var r=root;
                void Aim(Vector3 delta){
                    if(delta.sqrMagnitude>1e-12f)r=Quaternion.FromToRotation(r*Vector3.forward,delta)*r;
                }
                if(finger==0){
                    float reach=sign*Vector3.Dot(P(5)-P(2),right)/depth;
                    float fold=Mathf.Clamp01((.46f-reach)/.65f);
                    r*=Quaternion.AngleAxis(sign*(17*fold-80),Vector3.forward);
                }else{
                    var delta=P(k)-wrist;
                    float lateral=(k==22?.67f:.81f)*Vector3.Dot(delta,right)+(k==12?sign*.016f*depth:0);
                    float height=.17f*Vector3.Dot(delta,up)-(k==7?.073f:.055f)*depth;
                    var basis=wrist+axis*(k==7?.39f:.37f)+right*lateral+up*height;
                    Aim(P(k)-basis);
                    if(k>=17)r*=Quaternion.AngleAxis(sign*(k==22?17:5),Vector3.forward);
                    frame[k-1]=new Pose(basis,r);
                }
                for(int j=k;j<k+3;j++){
                    Aim(P(j+1)-P(j));
                    frame[j].rotation=j==3?r*Quaternion.AngleAxis(sign*8,Vector3.forward):r;
                }
                frame[k+3].rotation=r;
            }
        }
    }
}
