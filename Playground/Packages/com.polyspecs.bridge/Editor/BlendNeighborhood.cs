using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Editor
{
    // A freeform child is limited by the steepest competing gradient. Search
    // for the neighbours in the Editor, then ship only the child indices.
    // The Lens still evaluates the continuous gradients at the exact input.
    // The domain, resolution and tie handling are empirical (see BlendSpaceChecks).
    internal static class BlendNeighborhood
    {
        const int Steps=100;
        internal const int Limit=128;

        struct Gradient
        {
            public int other;
            public bool center;
            public double x,y,heading;
            public float reciprocal;
        }

        // Mono can keep intermediates in wider registers. Round at the
        // vector operation boundaries used by the single-precision player.
        static float Dot(Vector2 a,Vector2 b)=>(float)((float)(a.x*b.x)+(float)(a.y*b.y));
        static float Length(Vector2 p)=>(float)Math.Sqrt(Dot(p,p));

        static double Angle(Vector2 a,float r,Vector2 b,float distance)
        {
            if(r==0||distance==0)return 0;
            float dot=(float)(Dot(a,b)/(float)(r*distance));
            double theta=Math.Acos(Mathf.Clamp(dot,-1,1));
            return (float)(a.x*b.y)<(float)(a.y*b.x)?-theta:theta;
        }

        static Gradient[] Row(Vector2[] points,float[] radii,int index,bool polar)
        {
            var a=points[index];
            var row=new List<Gradient>(points.Length);
            for(int j=0;j<points.Length;j++){
                var b=points[j];
                if(a.Equals(b))continue;
                var g=new Gradient{other=j};
                if(!polar){
                    var d=b-a;
                    g.x=d.x;g.y=d.y;
                    g.reciprocal=(float)(1f/Dot(d,d));
                }else if(radii[index]==0||radii[j]==0)g.center=true;
                else{
                    double mean=((double)radii[index]+radii[j])*.5;
                    double dr=((double)radii[j]-radii[index])/mean;
                    double arc=Angle(a,radii[index],b,radii[j]);
                    double n=dr*dr+arc*arc;
                    if(n==0)continue;
                    g.x=dr/(n*mean);g.y=arc/n;g.heading=arc;
                }
                row.Add(g);
            }
            return row.ToArray();
        }

        static float[] Axis(float low,float high)
        {
            if(low==high)return new[]{low};
            float pad=(float)(.5f*(float)(high-low));
            low=(float)(low-pad);high=(float)(high+pad);
            var values=new float[Steps+1];
            for(int i=0;i<=Steps;i++){
                float left=(float)(low*(float)((float)(Steps-i)/Steps));
                float right=(float)(high*(float)((float)i/Steps));
                values[i]=left+right;
            }
            return values;
        }

        internal static int[][] Build(Vector2[] points,bool polar)
        {
            int size=points.Length;
            // Large fans keep analytic evaluation without a quadratic table.
            if(size>Limit||size<2)return null;
            var lo=points[0];var hi=lo;
            var radii=new float[size];

            for(int i=0;i<size;i++){
                lo=Vector2.Min(lo,points[i]);hi=Vector2.Max(hi,points[i]);
                radii[i]=Length(points[i]);
            }
            // Separated keys use all gradients. This avoids both the search
            // and a quantized boundary for ordinary layouts. Collinear speed
            // runs and overlapping keys may exclude a gradient altogether.
            float cell=2*Mathf.Max(hi.x-lo.x,hi.y-lo.y)/Steps;
            bool search=false;
            for(int i=1;i<size&&!search;i++)
            for(int j=0;j<i;j++){
                if(Vector2.Distance(points[i],points[j])<=cell||
                   polar&&radii[i]>0&&radii[j]>0&&Math.Abs(Angle(points[i],radii[i],points[j],radii[j]))<=2.0/Steps){
                    search=true;
                    break;
                }
            }
            if(!search)return null;
            var angles=new double[size];
            var limits=new Gradient[size][];
            var used=new bool[size,size];
            for(int i=0;i<size;i++)limits[i]=Row(points,radii,i,polar);
            var xs=Axis(lo.x,hi.x);var ys=Axis(lo.y,hi.y);
            foreach(float x in xs)foreach(float y in ys){
                var v=new Vector2(x,y);
                float radius=polar?Length(v):0;
                if(polar)for(int i=0;i<size;i++)angles[i]=Angle(points[i],radii[i],v,radius);
                for(int i=0;i<size;i++){
                    double best=polar?1-Math.Abs(angles[i])/Mathf.PI:1;
                    int limiter=-1;
                    foreach(var g in limits[i]){
                        double w;
                        if(!polar){
                            var d=v-points[i];
                            float dot=(float)((float)(d.x*(float)g.x)+(float)(d.y*(float)g.y));
                            w=1.0-(float)(dot*g.reciprocal);
                        }else if(g.center){
                            int moving=radii[i]!=0?i:g.other;
                            double angle=angles[moving];
                            double fraction=radius/(radii[moving]*(1+.25*angle*angle));
                            w=moving==i?fraction:1-fraction;
                        }else{
                            double angle=radius==0?g.heading:angles[i];
                            w=1-(((double)radius-radii[i])*g.x+angle*g.y);
                        }
                        if(w<best){best=w;limiter=g.other;}
                        if(best<=0)break;
                    }
                    if(limiter>=0&&best>5e-8)used[i,limiter]=true;
                }
            }
            var rows=new int[size][];
            for(int i=0;i<size;i++){
                var ids=new List<int>();
                for(int j=0;j<size;j++)if(used[i,j])ids.Add(j);
                rows[i]=ids.ToArray();
            }
            return rows;
        }
    }
}
