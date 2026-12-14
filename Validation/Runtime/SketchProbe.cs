using System;
using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    // Same array and string operations run in Unity and the exported scene.
    public class SketchProbe:MonoBehaviour
    {
        public Mesh sample;
        [NonSerialized] public List<float> results;
        [NonSerialized] public int phase,selected,drawn;
        int frames;

        public void Measure()
        {
            results=new List<float>();
            var values=new[]{1,2,3,4,5,6};
            Span<int> array=values;
            array.Slice(0,4).CopyTo(array.Slice(1));
            foreach(int n in array)results.Add(n);
            ReadOnlySpan<int> read=array;
            results.Add(read.Length);
            results.Add(read[4]);
            array[3]=65;
            results.Add(read[3]);
            results.Add(array.TryCopyTo(array.Slice(2))?1:0);
            array.Slice(1,2).Fill(7);
            array.Slice(4).Clear();
            var copy=read.ToArray();
            foreach(int n in copy)results.Add(n);
            var middle=new Span<int>(values,2,3);
            results.Add(middle==array.Slice(2,3)?1:0);
            results.Add(middle.Slice(1,0).IsEmpty?1:0);
            var text="Spotlight".AsSpan(1,3);
            results.Add(text[1]);results.Add(text.ToString()=="pot"?1:0);
            ReadOnlySpan<Vector3> points=new Vector3[]{Vector3.left,Vector3.up,Vector3.one};
            results.Add(points[1].y);results.Add(points[2].z);
        }
        void Start()
        {
            Measure();
            Debug.DrawLine(new Vector3(-.8f,-.5f,-.2f),new Vector3(.8f,-.5f,-.2f),Color.green,1f,false);
            phase=1;
        }
        void Update()
        {
            if(++frames>10)phase=2;
            Debug.DrawLine(new Vector3(-.8f,0,1),new Vector3(.8f,0,1),Color.blue,0,true);
            Debug.DrawRay(new Vector3(-.8f,.42f,1),Vector3.right*1.6f,Color.green,0,false);
        }
        void OnDrawGizmosSelected()
        {
            selected++;
            Gizmos.color=Color.magenta;
            Gizmos.DrawCube(new Vector3(1.5f,0,0),Vector3.one*.2f);
        }
        void OnDrawGizmos()
        {
            if(!sample)return;
            drawn++;
            var saved=Gizmos.matrix;
            var tint=Gizmos.color;
            Gizmos.color=Color.red;
            Gizmos.matrix=Matrix4x4.Translate(Vector3.left*1.2f);
            Gizmos.DrawCube(Vector3.zero,Vector3.one*.3f);
            Gizmos.matrix=Matrix4x4.TRS(Vector3.right*1.2f,Quaternion.identity,Vector3.one*.5f);
            Gizmos.color=Color.blue;
            Gizmos.DrawSphere(Vector3.zero,.3f);
            Gizmos.matrix=saved;
            Gizmos.color=Color.yellow;
            Gizmos.DrawMesh(sample,0,new Vector3(-1.2f,.6f,0),Quaternion.identity,Vector3.one*.25f);
            Gizmos.DrawWireMesh(sample,new Vector3(1.2f,.6f,0),Quaternion.identity,Vector3.one*.25f);
            Gizmos.DrawWireSphere(new Vector3(1.2f,-.6f,0),.15f);
            Gizmos.DrawWireCube(new Vector3(-1.2f,-.6f,0),Vector3.one*.23f);
            Gizmos.DrawFrustum(new Vector3(0,.8f,0),25,.5f,.2f,2);
            Gizmos.DrawRay(new Ray(new Vector3(-.45f,-.8f,0),Vector3.right));
            var points=new[]{new Vector3(-1,.6f,0),new Vector3(-.96f,.7f,0),
                new Vector3(-.87f,.7f,0),new Vector3(-.86f,.6f,0)};
            Gizmos.DrawLineList(points);
            Gizmos.DrawLineStrip(points.AsSpan(1,3),true);
            Gizmos.color=tint;
        }
    }
}
