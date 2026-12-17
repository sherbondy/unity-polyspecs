using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace PolySpecs.Checks.Editor
{
    public sealed class LiveMeshChecks
    {
        [Test]
        public void AnEditIsEmittedOncePerSharedMeshWithNoResyncForBoundsOrTopology()
        {
            var source=new Mesh();
            try{
                var points=new Vector3[4608];
                points[1]=Vector3.up;points[2]=Vector3.right;
                source.vertices=points;
                source.triangles=new[]{0,1,2};
                var feed=new LiveMeshFeed();
                int id=feed.Track(source);
                Assert.AreEqual(id,feed.Track(source));
                Assert.AreEqual(1,feed.Count);
                Assert.IsNull(feed.Changes(true));
                points[2999]=Vector3.back;
                source.vertices=points;
                var full=feed.Changes(false);
                Assert.AreEqual(1,full.Count);
                Assert.AreEqual(id,(int)full[0][0]);
                Assert.AreEqual(4608,(int)full[0][1]["n"]);
                var bytes=Convert.FromBase64String((string)full[0][2]);
                Assert.AreEqual(-1f,BitConverter.ToSingle(bytes,2999*12+8));
                Assert.IsNull(feed.Changes(false));
                points[2999]=Vector3.forward;
                points[92]=Vector3.left;
                source.vertices=points;
                var sparse=feed.Changes(false);
                var patches=(JArray)sparse[0][2];
                Assert.AreEqual(2,patches.Count);
                foreach(var row in patches)
                    Convert.FromBase64String((string)row[1]).CopyTo(bytes,(int)row[0]);
                Assert.AreEqual(1f,BitConverter.ToSingle(bytes,2999*12+8));
                Assert.AreEqual(-1f,BitConverter.ToSingle(bytes,92*12));
                Assert.IsNull(feed.Changes(false));
                source.bounds=new Bounds(Vector3.one,Vector3.one*5);
                var bounds=feed.Changes(false);
                Assert.AreEqual(0,((JArray)bounds[0][2]).Count);
                Assert.AreEqual(5f,(float)bounds[0][1]["size"][1]);
                source.triangles=new[]{2,1,0,1,0,2};
                var topology=feed.Changes(false);
                Assert.AreEqual(6,(int)topology[0][1]["parts"][0][0]);
                Assert.AreEqual(JTokenType.String,topology[0][2].Type);
                source.Clear();
                Assert.AreEqual(0,(int)feed.Changes(false)[0][1]["n"]);
                Assert.IsNull(feed.Changes(true));
                var frame=new JObject{{"v",1},{"t","frame"},{"s",13},{"e",8},{"changes",new JArray()},{"meshes",full}};
                var sent=new List<string>();
                PlayToLens.SendFrame(frame,sent.Add);
                Assert.GreaterOrEqual(sent.Count,3);
                var fragments=sent.Select(JObject.Parse).ToArray();
                for(int i=0;i<fragments.Length;i++){
                    var f=fragments[i];
                    Assert.AreEqual(13,(int)f["s"]);
                    Assert.AreEqual(8,(int)f["e"]);
                    Assert.AreEqual(i,(int)f["i"]);
                    Assert.AreEqual(fragments.Length,(int)f["n"]);
                    Assert.LessOrEqual(((string)f["data"]).Length,32768);
                }
                Assert.AreEqual(frame.ToString(Formatting.None),string.Concat(fragments.Select(f=>(string)f["data"])));
                frame["meshes"]=sparse;
                sent.Clear();PlayToLens.SendFrame(frame,sent.Add);
                Assert.AreEqual(frame.ToString(Formatting.None),sent.Single());
            }finally{Object.DestroyImmediate(source);}
        }

        [Test]
        public void DenseAndResizedBuffersHaveIndependentBaselines()
        {
            var prior=new byte[65536];
            var next=(byte[])prior.Clone();
            for(int i=0;i<next.Length;i+=96)next[i]=81;
            Assert.AreEqual(Convert.ToBase64String(next),(string)LiveMeshFeed.Encode(next,prior));
            Assert.AreEqual("",(string)LiveMeshFeed.Encode(Array.Empty<byte>(),prior));
            Assert.AreEqual(0,((JArray)LiveMeshFeed.Encode(next,next)).Count);
        }
    }
}
