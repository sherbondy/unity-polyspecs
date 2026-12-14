using System;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class PrecisionProbe : MonoBehaviour
    {
        public const int Sizes=80;
        public const int Columns=7;
        public float interval=.2f;
        [NonSerialized] public int[] steps=new int[Sizes*Columns];
        [NonSerialized] public float[] samples=new float[Sizes*Columns];
        [NonSerialized] public int flags;
        float member;
        static float shared;

        static void Advance(ref float t,float dt)=>t+=dt;
        static float Next(float t,float dt)=>t+dt;
        static float UpdateArgument(float t,float dt)
        {
            t+=dt;
            return t;
        }

        // A common tessellation pattern. The test uses an unrounded sum
        // in the branch and keeps the accumulated value in a float slot.
        void Measure(int n,int column)
        {
            int idx=(n-1)*Columns+column;
            float dt=1f/n;
            float local=dt;
            member=shared=samples[idx]=dt;
            for(int step=1;step<=n+1;step++){
                float x=column==1?member:column==2?shared:column==3?samples[idx]:local;
                samples[idx]=x;
                if(x+dt>1f){steps[idx]=step;break;}
                if(column==0)local+=dt;
                if(column==1)member+=dt;
                if(column==2)shared+=dt;
                if(column==3)samples[idx]+=dt;
                if(column==4)Advance(ref local,dt);
                if(column==5)local=Next(local,dt);
                if(column==6)local=UpdateArgument(local,dt);
            }
        }

        void Start()
        {
            for(int n=1;n<=Sizes;n++)for(int c=0;c<Columns;c++)Measure(n,c);
            if(interval==.2f)flags|=1;
            if((double)interval>.2)flags|=2;
            if(.2f+interval>.4)flags|=4;
            if(Next(interval,.8f)==1f)flags|=8;
            double wide=.2;
            if(wide+.8==1.0)flags|=16;
        }
    }
}
