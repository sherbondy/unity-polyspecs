using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    // Exercise coordinate loops with both value types, including negative
    // extents, an edit through ref, and equality after a local mutation.
    public sealed class CoordinateTrial : MonoBehaviour
    {
        public int checks, count, firstFailure;
        public bool complete;
        public float[] samples=new float[72];
        void Check(bool value)
        {
            checks++;
            if(!value&&firstFailure==0)firstFailure=checks;
        }
        void Measure(int value){samples[count++]=value;}
        static void Move(ref Vector3Int p){p+=Vector3Int.forward;}
        static int Upper(RectInt area){return area.xMax;}
        void Start()
        {
            Vector2Int a=new Vector2Int(int.MaxValue,int.MinValue);
            var b=a+new Vector2Int(1,-1);
            Check(b.x==int.MinValue&&b.y==int.MaxValue);
            var p=new Vector3Int(-4,17,int.MaxValue);
            Move(ref p);
            Check(p.z==int.MinValue);
            p-=Vector3Int.forward;
            Check(p.z==int.MaxValue);
            var plane=new Vector3Int(8,6);
            Check(plane.z==0&&plane.x==8&&plane.y==6);
            var overflow=new RectInt(int.MaxValue,-11,2,7);
            Check(Upper(overflow)==int.MaxValue);
            Check(overflow.xMin==int.MinValue+1);
            for(int step=0;step<4;step++){
                var rect=new RectInt(-5,3,step%2==0?19:-19,step<2?13:-13);
                var positions=new List<Vector3Int>();
                var row=new List<Vector2Int>();
                int horizontal=0,vertical=0,sum=0;
                for(int y=rect.yMin;y<rect.yMax;y++){
                    row.Clear();
                    for(int x=rect.xMin;x<rect.xMax;x++){
                        var v=new Vector3Int(x,y,step);
                        var point=new Vector2Int(x,y);
                        Check(!positions.Contains(v));
                        if(row.Contains(point+Vector2Int.left))horizontal++;
                        if(positions.Contains(v-Vector3Int.up))vertical++;
                        positions.Add(v);
                        row.Add(point);
                        Move(ref v);
                        Check(!positions.Contains(v));
                        Check(positions.Contains(v+Vector3Int.back));
                        Check(row.Contains(point));
                        sum+=x*5-y*3+step;
                    }
                }
                Check(positions.Count==247&&row.Count==19);
                Check(horizontal==234&&vertical==228);
                bool threw=false;
                var iterator=positions.GetEnumerator();
                Check(iterator.MoveNext());
                positions.Add(Vector3Int.one);
                try{iterator.MoveNext();}catch(InvalidOperationException){threw=true;}
                Check(threw);
                Measure(rect.x);Measure(rect.y);Measure(rect.width);Measure(rect.height);
                Measure(rect.xMin);Measure(rect.yMin);Measure(rect.xMax);Measure(rect.yMax);
                Measure(positions.Count);Measure(row.Count);Measure(horizontal);Measure(vertical);
                Measure(sum);Measure(positions.Capacity);Measure(row.Capacity);
            }
            complete=true;
        }
    }
}
