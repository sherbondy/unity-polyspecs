using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using NUnit.Framework;

namespace PolySpecs.Checks.Editor
{
    public sealed class GridArithmeticChecks
    {
        // Deliberately include both ends of Int32, negative extents, values
        // outside exact float range and a mix of large and small coordinates.
        internal static IEnumerable<string> Rows(int count)
        {
            var random=new System.Random(991);
            var edge=new[]{0,1,-1,7,-4,16,-64,46341,65536,-65537,16777217,int.MinValue,int.MaxValue};
            int Value(int i,int k)
            {
                if(i<edge.Length)return edge[(i+k)%edge.Length];
                if(i%3==0)return random.Next(-100,100);
                if(i%3==1)return random.Next(-60000,60000);
                return random.Next(int.MinValue,int.MaxValue);
            }
            for(int i=0;i<count;i++){
                var line=new List<int>();
                var a=new Vector3Int(Value(i,0),Value(i,3),Value(i,5));
                var b=new Vector3Int(Value(i,7),Value(i,8),Value(i,10));
                var u=(Vector2Int)a;
                var w=(Vector2Int)b;
                void Pair(Vector2Int p){line.Add(p.x);line.Add(p.y);}
                void Point(Vector3Int p){line.Add(p.x);line.Add(p.y);line.Add(p.z);}
                void Single(float n){line.Add(float.IsNaN(n)?int.MaxValue:BitConverter.SingleToInt32Bits(n));}
                void Area(RectInt rect){Pair(rect.position);Pair(rect.size);Pair(rect.min);Pair(rect.max);Single(rect.center.x);Single(rect.center.y);line.Add(rect.GetHashCode());}
                void Volume(BoundsInt box){Point(box.position);Point(box.size);Point(box.min);Point(box.max);Single(box.center.x);Single(box.center.y);Single(box.center.z);line.Add(box.GetHashCode());}
                Point(a);Point(b);
                line.Add(u.GetHashCode());line.Add(a.GetHashCode());
                line.Add(u.sqrMagnitude);line.Add(a.sqrMagnitude);
                Single(u.magnitude);Single(a.magnitude);
                Single(Vector2Int.Distance(u,w));Single(Vector3Int.Distance(a,b));
                Pair(Vector2Int.Scale(u,w));Point(Vector3Int.Scale(a,b));
                var v=u;v.Scale(w);Pair(v);
                var p=a;p.Scale(b);Point(p);
                var rect=new RectInt(u,w);
                var box=new BoundsInt(a,b);
                Area(rect);Volume(box);
                rect.xMin=w.y;rect.yMax=u.x;
                box.yMax=b.z;box.zMin=a.x;
                Area(rect);Volume(box);
                rect.SetMinMax(w,u);box.SetMinMax(b,a);
                Area(rect);Volume(box);
                rect.ClampToBounds(new RectInt(-6,-8,20,16));
                box.ClampToBounds(new BoundsInt(5,-1,-7,11,8,16));
                Area(rect);Volume(box);
                var f=(Vector3)a;
                Single(f.x);Single(f.y);Single(f.z);
                Point(Vector3Int.RoundToInt(f));
                yield return string.Join(" ",line);
            }
        }

        [Test]
        public void CaptureSignedGridValues()
        {
            Assert.AreEqual(1,Vector3Int.Distance(new Vector3Int(int.MaxValue,0,0),new Vector3Int(int.MinValue,0,0)));
            Assert.Throws<OverflowException>(()=>{var p=new Vector2Int(int.MinValue,1)/-1;});
            Assert.Throws<IndexOutOfRangeException>(()=>{var p=Vector3Int.zero;p[3]=0;});
            Directory.CreateDirectory("Builds/Captures");
            File.WriteAllLines("Builds/Captures/grid-arithmetic.log",Rows(1024));
        }
    }
}
