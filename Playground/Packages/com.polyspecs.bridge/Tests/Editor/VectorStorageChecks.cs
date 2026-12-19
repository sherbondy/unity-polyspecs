#if UNITY_6000_7_OR_NEWER
using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class VectorStorageChecks
    {
        sealed class Pose
        {
            public Vector2 cursor;
            public Vector3 position;
            public Vector4 weights;
            public Quaternion spin;
        }

        static Vector3 previous;
        static Quaternion previousRotation;

        static void Move(ref Vector3 first,ref Vector3 second,Vector3 copy)
        {
            first.x+=copy.z;
            second.z=first.x-copy.x;
            copy.y=33;
            first.y+=second.z;
        }

        static float[] Read(int seed)
        {
            // The first call observes CLR zero initialization, including w.
            var old=previous;
            var start=previousRotation;
            var model=new Pose();
            Quaternion initial=model.spin;
            Vector4 weights=model.weights;
            model.position=new Vector3(seed%31,seed%223,seed%71);
            model.cursor.Set(seed%101,seed%7);
            var cursor=model.cursor;
            var copy=model.position;
            Move(ref model.position,ref model.position,model.position);
            model.cursor.y+=2;
            model.weights=new Vector4(model.position.x,model.position.y,model.position.z,cursor.x);
            var captured=model.weights;
            model.weights.w=cursor.y;
            var pair=new[]{copy,model.position};
            Move(ref pair[0],ref pair[1],pair[0]);
            previous=pair[0];
            previous.z+=pair[1].y;
            model.spin=Quaternion.FromToRotation(copy,model.position);
            var spin=model.spin;
            model.spin.w=0;
            previousRotation=spin*new Quaternion(.25f,-.25f,.5f,.5f);
            var direction=previousRotation*new Vector3(.5f,-.25f,.125f);
            return new[]{
                initial.w,weights.w,old.x,old.y,old.z,
                cursor.x,cursor.y,model.cursor.y,copy.x,copy.y,copy.z,
                model.position.x,model.position.y,model.position.z,
                captured.w,model.weights.w,pair[0].x,pair[0].y,pair[0].z,
                pair[1].x,pair[1].y,pair[1].z,previous.z,model.spin.w,
                start.x,start.y,start.z,start.w,spin.x,spin.y,spin.z,spin.w,
                previousRotation.x,previousRotation.y,previousRotation.z,previousRotation.w,
                direction.x,direction.y,direction.z
            };
        }

        [Test]
        public void VectorAndRotationValueLoads()
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.Register(typeof(VectorStorageChecks));
            compiler.Register(typeof(Pose));
            Func<int,float[]> read=Read;
            var entry=compiler.RegisterCallback(read.Method);
            var program=compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            foreach(var call in new[]{"vectorValue","vectorField","rotationProduct","rotationBetween"})
                StringAssert.Contains("R."+call+"(",program);
            previous=default;
            previousRotation=default;
            var random=new System.Random(1643);
            var inputs=Enumerable.Range(0,128).Select(i=>i switch{
                0=>7,1=>0,2=>int.MinValue,3=>int.MaxValue,_=>random.Next(int.MinValue,int.MaxValue)
            }).ToArray();
            var expected=inputs.Select(read).ToArray();
            Assert.IsTrue(expected.All(row=>row.Length==39));
            const string dir="Builds/Captures/vector-storage";
            Directory.CreateDirectory(dir);
            File.WriteAllText(dir+"/methods.js",program);
            File.WriteAllText(dir+"/scene.json",JsonConvert.SerializeObject(new{
                v=1,valueContracts=true,types=compiler.types,symbols=compiler.symbols,nodes=Array.Empty<int>()
            }));
            File.WriteAllText(dir+"/expected.json",JsonConvert.SerializeObject(new{entry,inputs,expected}));
        }
    }
}
#endif
