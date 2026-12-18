#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    // Play Mode on loopback only. Simulator reads the native RenderMesh
    // on both copies and replies after each edit becomes visible.
    public sealed class LiveGeometryChecks
    {
        static readonly Type Player=Type.GetType("PolySpecs.Editor.PlayToLens, PolySpecs.Editor");
        static T Read<T>(string name)=>(T)Player.GetProperty(name).GetValue(null);
        static int Epoch=>Read<int>("Epoch");
        static int Sequence=>Read<int>("Sequence");
        const int Count=4608;
        GameObject eye,left,right;
        Mesh shape,stream;
        Material ink;

        [Serializable] sealed class Result
        {
            public string unity=Application.unityVersion;
            public int changedFrames,assetSnapshots,unnecessaryRestarts,vertices=Count,acknowledged=8;
        }

        [TearDown] public void Clean()
        {
            foreach(var obj in new Object[]{eye,left,right,shape,stream,ink})if(obj)Object.Destroy(obj);
        }

        GameObject Card(string label,float x)
        {
            var go=new GameObject(label,typeof(MeshFilter),typeof(MeshRenderer));
            go.transform.position=new Vector3(x,0,1.1f);
            go.GetComponent<MeshFilter>().sharedMesh=shape;
            go.GetComponent<MeshRenderer>().sharedMaterial=ink;
            return go;
        }

        IEnumerator Verify(int step)
        {
            var end=Time.realtimeSinceStartup+24;
            string token=step.ToString();
            while(LensBridge.Read("geometry.ack")!=token){
                Assert.Less(Time.realtimeSinceStartup,end,"No render reply for step "+step+" "+Read<string>("Status")+
                    " (last reply "+LensBridge.Read("geometry.progress")+")");
                LensBridge.Send("geometry.check",step+" "+LiveObjectIds.Get(left)+" "+LiveObjectIds.Get(right));
                yield return new WaitForSecondsRealtime(.16f);
            }
            yield return new WaitForSecondsRealtime(.2f);
        }

        [UnityTest] public IEnumerator SharedGeometry()
        {
            if(Player==null||!Read<bool>("Enabled")||Read<bool>("WiFi")||Read<string>("Endpoint")!="ws://127.0.0.1:7568")
                Assert.Ignore("Start the private LiveGeometryTrials host on loopback first.");
            eye=new GameObject("Live geometry eye");
            var camera=eye.AddComponent<Camera>();camera.tag="MainCamera";camera.nearClipPlane=.05f;
            ink=new Material(Shader.Find("Unlit/Color")){color=Color.white};
            shape=new Mesh{name="Sample pair"};
            var positions=new Vector3[Count];
            var colors=new Color[Count];
            var paint=new Color32[Count];
            for(int i=0;i<Count;i++){
                positions[i]=new Vector3((i%64-32)*.005f,(i/64-36)*.004f,0);
                colors[i]=Color.red;
                paint[i]=Color.green;
            }
            positions[0]=new Vector3(-.1f,-.1f,0);
            positions[1]=new Vector3(-.1f,.1f,0);
            positions[2]=new Vector3(.1f,.1f,0);
            positions[3]=new Vector3(.1f,-.1f,0);
            shape.vertices=positions;shape.colors=colors;shape.triangles=new[]{0,1,2};
            stream=new Mesh{name="Color stream"};
            stream.SetVertexBufferParams(Count,new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4));
            stream.SetVertexBufferData(paint,0,0,Count);
            left=Card("Override",-.2f);
            right=Card("Original",.2f);
            var renderer=left.GetComponent<MeshRenderer>();
            renderer.additionalVertexStreams=stream;
            Player.GetMethod("Resync").Invoke(null,null);
            yield return Verify(1);
            int start=Epoch,seq=Sequence;
            positions[0].x=-.08f;shape.vertices=positions;
            yield return Verify(2);
            positions[0].x=-.06f;shape.vertices=positions;
            paint[0]=Color.blue;stream.SetVertexBufferData(paint,0,0,1);
            yield return Verify(3);
            paint[0]=Color.yellow;stream.SetVertexBufferData(paint,0,0,1);
            yield return Verify(4);
            shape.triangles=new[]{0,1,2,2,3,0};
            yield return Verify(5);
            colors[0]=Color.magenta;shape.colors=colors;
            yield return Verify(6);
            Assert.AreEqual(start,Epoch,"Vertex edits restarted the scene");
            var frames=Sequence-seq;Assert.GreaterOrEqual(frames,5);
            renderer.additionalVertexStreams=null;
            yield return Verify(7);
            int rebind=Epoch;
            Assert.AreEqual(start+1,rebind,"A stream reassignment needs exactly one asset snapshot");
            positions[0].x=-.11f;shape.vertices=positions;
            yield return Verify(8);
            Assert.AreEqual(rebind,Epoch,"A post-snapshot vertex edit restarted the scene");
            File.WriteAllText("Builds/live-geometry-check.json",JsonUtility.ToJson(new Result{
                changedFrames=frames+Sequence,assetSnapshots=rebind-start,unnecessaryRestarts=Epoch-start-1
            },true));
        }
    }
}
#endif
