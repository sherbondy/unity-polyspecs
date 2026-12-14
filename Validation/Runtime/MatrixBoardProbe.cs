using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    public class MatrixBoardProbe:MonoBehaviour
    {
        [NonSerialized] public List<float> results;
        [NonSerialized] public int phase;
        int[,] cells={{1,3,6,8},{9,12,15,19},{20,22,24,28}};
        [NonSerialized] public Vector3[,,] points;

        void Add(float value)=>results.Add(value);

        public void Measure()
        {
            results=new List<float>();
            var a=(int[,])cells.Clone();
            Add(a.Rank);Add(a.Length);Add(a.GetLength(0));Add(a.GetLength(1));
            Add(a.GetLowerBound(0));Add(a.GetUpperBound(0));Add(a.GetUpperBound(1));
            Add(a[1,2]);a[1,2]=-3;Add(a[1,2]);Add(cells[1,2]);
            Array.Copy(a,0,a,2,9);
            Array.Clear(a,3,3);
            a.SetValue(31,1,2);
            Add((int)a.GetValue(1,2));
            for(int y=0;y<3;y++)for(int x=0;x<4;x++)Add(a[y,x]);
            var line=new int[5];
            Array.Copy(new[]{2,4,6,8,10},line,5);
            Array.Clear(line,1,2);
            for(int i=0;i<line.Length;i++)Add(line[i]);
            points=new Vector3[2,4,3];
            Add(points.Rank);Add(points.GetLength(2));Add(points[1,2,0].magnitude);
            points[1,2,0]=new Vector3(1,2,3);
            points[1,2,0].x+=5;
            Add(points[1,2,0].x);
            var copy=(Vector3[,,])points.Clone();
            copy[1,2,0].Normalize();Add(copy[1,2,0].x);Add(points[1,2,0].x);
            Array.Clear(points,0,points.Length);Add(points[1,2,0].magnitude);
            var strings=new string[2,2];
            strings[0,1]="match";
            Add(strings[0,1].Length);Add(strings[1,0]==null?1:0);
            var other=new Transform[2,3];
            other[1,2]=transform;Add(other[1,2]==transform?1:0);Add(other[0,2]?1:0);
        }
        void Start(){Measure();phase=1;}
    }
}
