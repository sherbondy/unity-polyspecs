using System;
using System.IO;
using System.Linq;
using System.Text;
using NUnit.Framework;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Checks.Editor
{
    public sealed class PlayerOrderChecks
    {
#if UNITY_6000_4_OR_NEWER
        [Test]
        public void LiveHandlesPreserveWideIdsAcrossSnapshotsWithoutReusingRemovedSlots()
        {
            var ids=new LiveObjectIds.Table();
            var first=EntityId.FromULong(0x0020000000000001UL);
            var adjacent=EntityId.FromULong(0x0020000000000000UL);
            var next=EntityId.FromULong(0x8020000000000001UL);
            Assert.Zero(ids.Map(EntityId.None,true));
            Assert.Zero(ids.Map(first,false));
            var a=ids.Map(first,true);
            var b=ids.Map(adjacent,true);
            var c=ids.Map(next,true);
            Assert.Greater(a,0);
            Assert.AreEqual(3,new[]{a,b,c}.Distinct().Count());
            Assert.AreEqual(a,ids.Map(first,true));
            ids.Retain(new System.Collections.Generic.HashSet<int>{c});
            Assert.AreEqual(c,ids.Map(next,false));
            Assert.Zero(ids.Map(first,false));
            Assert.Greater(ids.Map(first,true),c);
        }

        [Test]
        public void EqualPriorityCallbacksFollowAuthoredOrderRegardlessOfEntityIds()
        {
            var a=new GameObject("A");
            var b=new GameObject("B");
            try{
                var scene=a.scene;
                var records=new System.Collections.Generic.List<(Component instance,Scene scene,Newtonsoft.Json.Linq.JObject row)>{
                    (a.transform,scene,new Newtonsoft.Json.Linq.JObject()),
                    (b.transform,scene,new Newtonsoft.Json.Linq.JObject())
                };
                var report=new BuildReport();
                for(int i=0;i<2;i++){
                    // The two inputs have the same identities but opposite
                    // authored orders. Sorting by either ID must fail once.
                    SceneCompiler.RegistrationSequence(records,new(),null,report);
                    Assert.AreEqual(1,(int)records[0].row["sequence"]);
                    Assert.AreEqual(2,(int)records[1].row["sequence"]);
                    Assert.Zero(report.playerRankedScripts);
                    records.Reverse();
                }
            }finally{
                UnityEngine.Object.DestroyImmediate(a);
                UnityEngine.Object.DestroyImmediate(b);
            }
        }

#if UNITY_6000_7_OR_NEWER
        [Test]
        public void SavedScriptsAndBodiesKeepSeparateRegistrationOrders()
        {
            string path="Assets/PolySpecs-order-"+Guid.NewGuid().ToString("N")+".unity";
            var previous=SceneManager.GetActiveScene();
            Scene scene=default;
            try{
                // Unity refuses NewScene(Additive) with an untitled scene open.
                // Import an empty scene without touching the user's unsaved work.
                File.WriteAllText(path,"%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n"+
                    "--- !u!1660057539 &9223372036854775807\nSceneRoots:\n  m_ObjectHideFlags: 0\n  m_Roots: []\n");
                UnityEditor.AssetDatabase.ImportAsset(path,UnityEditor.ImportAssetOptions.ForceSynchronousImport);
                scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Additive);
                Assert.IsTrue(SceneManager.SetActiveScene(scene));
                Component[] copies={new GameObject("A").AddComponent<PolyIgnore>(),
                    new GameObject("B").AddComponent<PolyVolume>(),new GameObject("C").AddComponent<PolyIgnore>()};
                var bodies=copies.Select(c=>c.gameObject.AddComponent<Rigidbody>()).ToArray();
                var joints=copies.Select(c=>c.gameObject.AddComponent<CharacterJoint>()).ToArray();
                var hinge=copies[0].gameObject.AddComponent<HingeJoint>();
                var shapes=copies.Select(c=>c.gameObject.AddComponent<SphereCollider>()).ToArray();
                var box=copies[1].gameObject.AddComponent<BoxCollider>();
                Assert.IsTrue(EditorSceneManager.SaveScene(scene,path));
                ulong FileId(Component value)=>UnityEditor.GlobalObjectId.GetGlobalObjectIdSlow(value).targetObjectId;
                var reverse=copies.OrderByDescending(FileId).ToArray();
                Assert.AreEqual(3,reverse.Select(FileId).Where(i=>i!=0).Distinct().Count());
                var late=new GameObject("Unsaved").AddComponent<PolyIgnore>();
                var input=new Component[]{reverse[0],reverse[0].transform,reverse[1],late,reverse[2]};
                var rows=input.Select(c=>(instance:c,scene,row:new JObject())).ToList();
                var report=new BuildReport();
                SceneCompiler.RegistrationSequence(rows,new(),null,report);
                CollectionAssert.AreEqual(new[]{5,2,3,4,1},rows.Select(r=>(int)r.row["sequence"]));
                Assert.Zero(report.playerRankedScripts);
                SceneCompiler.RegistrationSequence(new(),rows,null,report);
                CollectionAssert.AreEqual(new[]{1,2,3,4,5},rows.Select(r=>(int)r.row["sequence"]));

                var actors=bodies.OrderByDescending(FileId)
                    .Select(c=>(instance:(Component)c,scene,row:new JObject())).ToList();
                actors.Insert(1,(copies[0].transform,scene,new JObject()));
                SceneCompiler.RegistrationSequence(new(),actors,null,report);
                CollectionAssert.AreEqual(new[]{4,2,3,1},actors.Select(r=>(int)r.row["sequence"]));

                // Supply the reverse of each family's serialized order, interleaved
                // with the other families, an unsaved component and an unrelated type.
                var constraint=joints.OrderByDescending(FileId).ToArray();
                var shape=shapes.OrderByDescending(FileId).ToArray();
                var fresh=copies[0].gameObject.AddComponent<FixedJoint>();
                Component[] mixed={constraint[0],shape[0],bodies[0],constraint[1],fresh,
                    shape[1],copies[1],constraint[2],shape[2],box,hinge};
                var spatial=mixed.Select(c=>(instance:c,scene,row:new JObject())).ToList();
                SceneCompiler.RegistrationSequence(new(),spatial,null,report);
                CollectionAssert.AreEqual(new[]{11,10,3,8,5,9,7,4,6,2,1},
                    spatial.Select(r=>(int)r.row["sequence"]));
                Assert.Zero(report.playerRankedPhysics);
            }finally{
                if(previous.IsValid()&&previous.isLoaded)SceneManager.SetActiveScene(previous);
                if(scene.IsValid())EditorSceneManager.CloseScene(scene,true);
                UnityEditor.AssetDatabase.DeleteAsset(path);
            }
        }

#endif
        [Test]
        public void ReplacingASceneObjectCannotReuseItsLiveHandle()
        {
            var go=new GameObject("Replacement");
            try{
                var a=LiveObjectIds.Get(go,true);
                Assert.Greater(a,0);
                Assert.AreEqual(a,LiveObjectIds.Get(go));
                UnityEngine.Object.DestroyImmediate(go);
                Assert.Zero(LiveObjectIds.Get(go));
                go=new GameObject("Replacement");
                Assert.Zero(LiveObjectIds.Get(go));
                Assert.AreNotEqual(a,LiveObjectIds.Get(go,true));
            }finally{UnityEngine.Object.DestroyImmediate(go);}
        }
#endif
        [Test]
        public void PhysicsWithoutAPlayerFollowsHierarchyEvenWhenInstancesWereCreatedInReverse()
        {
            var root=new GameObject("Assembly");
            try{
                int[] Capture(bool reverse)
                {
                    GameObject Part(string name)
                    {
                        var go=new GameObject(name);
                        go.transform.SetParent(root.transform,false);
                        go.AddComponent<Rigidbody>();
                        go.AddComponent<BoxCollider>();
                        go.AddComponent<SphereCollider>();
                        go.AddComponent<FixedJoint>();
                        return go;
                    }
                    var first=Part(reverse?"B":"A");
                    var second=Part(reverse?"A":"B");
                    if(reverse)second.transform.SetAsFirstSibling();
                    var report=new BuildReport();
                    var compiler=new SceneCompiler(new BuildOptions{includeAudio=false},report);
                    compiler.Capture();
                    Assert.IsFalse(report.Failed,report.ToJson());
                    var parentId=compiler.Id(root.transform);
                    var ranks=compiler.data["nodes"].Where(n=>(int)n["parent"]==parentId)
                        .SelectMany(n=>new[]{
                            (int)n["body"]["sequence"],(int)n["joints3D"][0]["sequence"],
                            (int)n["shapes"][0]["sequence"],(int)n["shapes"][1]["sequence"]
                        }).ToArray();
                    UnityEngine.Object.DestroyImmediate(first);
                    UnityEngine.Object.DestroyImmediate(second);
                    return ranks;
                }
                var expected=Capture(false);
                Assert.AreEqual(8,expected.Length);
                CollectionAssert.AreEqual(Enumerable.Range(expected[0],8),expected);
                CollectionAssert.AreEqual(expected,Capture(true));
            }finally{
                UnityEngine.Object.DestroyImmediate(root);
            }
        }

        [Test]
        public void UnreadablePlayerTableStaysVisibleToStrictBuildsAndTextureRetries()
        {
            var preparation=new BuildReport{playerPrepared=true,playerTarget="StandaloneOSX"};
            var missing=Path.Combine(Path.GetTempPath(),"PolySpecs-"+Guid.NewGuid().ToString("N"),"Player.exe");
            new PlayerOrder().Read(missing,new[]{"Assets/Test.unity"},preparation);
            var first=preparation.BeginAttempt(1);
            Assert.AreEqual("PS350",first.issues.Single().code);
            first.Warn("PS309","Budget","Retry");
            first.packageBytes=25000001;
            var retry=preparation.BeginAttempt(2);
            Assert.AreEqual(2,retry.attempts);
            Assert.AreEqual(0,retry.packageBytes);
            Assert.AreEqual("StandaloneOSX",retry.playerTarget);
            Assert.IsTrue(retry.playerPrepared);
            Assert.AreEqual("PS350",retry.issues.Single().code);
            Assert.AreEqual("warning",retry.issues.Single().severity);
            Assert.AreNotSame(first.issues[0],retry.issues[0]);
        }

        [Test]
        public void RepeatedPlayerRootNamesRequireAnExactBijection()
        {
            string folder=Path.Combine(Path.GetTempPath(),"PolySpecs-"+Guid.NewGuid().ToString("N"));
            string data=Path.Combine(folder,"Player_Data");
            var scene=EditorSceneManager.NewPreviewScene();
            try{
                BoxCollider Root(float x){
                    var go=new GameObject("Spawn");
                    SceneManager.MoveGameObjectToScene(go,scene);
                    go.transform.localPosition=new Vector3(x,2,3);
                    return go.AddComponent<BoxCollider>();
                }
                var a=Root(7);
                var b=Root(-5);
                Directory.CreateDirectory(data);
                Packed(Path.Combine(data,"globalgamemanagers.assets"),(1,1,w=>w.Write(0)));
                PlayerOrder Player(float x){
                    void Pose(BinaryWriter w,int owner,float px){
                        Pointer(w,owner);
                        w.Write(0f);w.Write(0f);w.Write(0f);w.Write(1f);
                        w.Write(px);w.Write(2f);w.Write(3f);
                        w.Write(1f);w.Write(1f);w.Write(1f);
                        w.Write(0);Pointer(w,0);
                    }
                    Packed(Path.Combine(data,"level0"),
                        (1,1,w=>ObjectRecord(w,"Spawn",3,50)),
                        (2,1,w=>ObjectRecord(w,"Spawn",4,10)),
                        (3,4,w=>Pose(w,1,-5)),
                        (4,4,w=>Pose(w,2,x)),
                        (50,65,w=>Pointer(w,1)),(10,65,w=>Pointer(w,2)));
                    var report=new BuildReport();
                    var player=new PlayerOrder();
                    player.Read(Path.Combine(folder,"Player.exe"),new[]{scene.path},report);
                    Assert.IsEmpty(report.issues);
                    return player;
                }
                var table=Player(7);
                var ranks=table.Resolve(scene);
                Assert.AreEqual(10,ranks[a]);
                Assert.AreEqual(50,ranks[b]);
                Assert.IsEmpty(Player(-5).Resolve(scene));
                b.transform.localScale=Vector3.one*2;
                Assert.IsEmpty(table.Resolve(scene));
                b.transform.localScale=Vector3.one;
                a.transform.localPosition=b.transform.localPosition;
                Assert.IsEmpty(table.Resolve(scene));
            }finally{
                EditorSceneManager.ClosePreviewScene(scene);
                if(Directory.Exists(folder))Directory.Delete(folder,true);
            }
        }

        [Test]
        public void BackgroundLevelsKeepAttachedShapeMembershipInHierarchyOrder()
        {
            var root=new GameObject("Cluster");
            try{
                var body=root.AddComponent<Rigidbody2D>();
                var a=root.AddComponent<BoxCollider2D>();
                var b=root.AddComponent<CircleCollider2D>();
                var branch=new GameObject("Nested");
                branch.transform.SetParent(root.transform,false);
                var c=branch.AddComponent<BoxCollider2D>();
                var other=new GameObject("Separate body");
                other.transform.SetParent(root.transform,false);
                other.AddComponent<Rigidbody2D>();
                var ignored=other.AddComponent<BoxCollider2D>();
                var attached=new System.Collections.Generic.List<Collider2D>();
                body.GetAttachedColliders(attached);
                CollectionAssert.AreEquivalent(new Collider2D[]{a,b,c},attached);
                var first=SceneCompiler.PreviewAttachments(body,attached);
                attached.Reverse();
                var second=SceneCompiler.PreviewAttachments(body,attached);
                foreach(var shape in attached)Assert.AreEqual(first[shape],second[shape]);
                Assert.AreEqual(0,first[a]);
                Assert.AreEqual(1,first[b]);
                Assert.AreEqual(2,first[c]);
                Assert.IsFalse(first.ContainsKey(ignored));
                attached.Remove(b);
                var removed=SceneCompiler.PreviewAttachments(body,attached);
                Assert.AreEqual(1,removed[c]);
                Assert.IsFalse(removed.ContainsKey(b));
            }
            finally{UnityEngine.Object.DestroyImmediate(root);}
        }

        // Construct a tiny serialized object table to exercise the reader
        // without invoking the user's build processors in an Edit Mode test.
        static void Pointer(BinaryWriter w,long id,int file=0){w.Write(file);w.Write(id);}
        static void Name(BinaryWriter w,string value){
            var data=Encoding.UTF8.GetBytes(value);
            w.Write(data.Length);w.Write(data);
            while((w.BaseStream.Position&3)!=0)w.Write((byte)0);
        }
        static void Packed(string path,params (long id,int type,Action<BinaryWriter> payload)[] rows)
            =>PackedVersion(path,22,rows);
        static void PackedVersion(string path,int format,params (long id,int type,Action<BinaryWriter> payload)[] rows)
        {
            using var file=new BinaryWriter(File.Create(path));
            void Big(long value,int bytes){
                for(int i=bytes-1;i>=0;i--)file.Write((byte)(value>>(i*8)));
            }
            const int start=2048;
            file.Write(0L);Big(format,4);file.Write(new byte[12]);
            file.Write(0L);Big(start,8);file.Write(0L);
            file.Write(Encoding.UTF8.GetBytes(Application.unityVersion+"\0"));
            file.Write(0);file.Write(false);
            file.Write(rows.Length);
            foreach(var row in rows){
                file.Write(row.type);
                file.Write(new byte[row.type==114?35:19]);
            }
            using var data=new MemoryStream();
            using var writer=new BinaryWriter(data);
            file.Write(rows.Length);
            int index=0;
            foreach(var row in rows){
                while((file.BaseStream.Position&3)!=0)file.Write((byte)0);
                var offset=data.Position;
                row.payload(writer);
                file.Write(row.id);file.Write(offset);
                file.Write((int)(data.Position-offset));file.Write(index++);
            }
            file.Write(0);file.Write(1);
            file.Write(new byte[21]);file.Write(Encoding.UTF8.GetBytes("globalgamemanagers.assets\0"));
            file.BaseStream.Position=start;
            file.Write(data.ToArray());
            file.BaseStream.Position=24;Big(file.BaseStream.Length,8);
        }
        static void ObjectRecord(BinaryWriter w,string name,int transform,params int[] components)
        {
            w.Write(1+components.Length);Pointer(w,transform);
            foreach(var id in components)Pointer(w,id);
            w.Write(0);Name(w,name);
        }
        static void TransformRecord(BinaryWriter w,int owner,int parent,params int[] children)
        {
            Pointer(w,owner);w.Write(new byte[40]);w.Write(children.Length);
            foreach(int id in children)Pointer(w,id);
            Pointer(w,parent);
        }
        [TestCase(22)]
        [TestCase(26)]
        public void PlayerLoads2DRootsByTransformAndConstraintsByComponent(int format)
        {
            string folder=Path.Combine(Path.GetTempPath(),"PolySpecs-"+Guid.NewGuid().ToString("N"));
            string data=Path.Combine(folder,"Player_Data"),level=Path.Combine(data,"level0");
            var scene=EditorSceneManager.NewPreviewScene();
            try{
                var a=new GameObject("Carrier");
                var b=new GameObject("Payload");
                SceneManager.MoveGameObjectToScene(a,scene);
                SceneManager.MoveGameObjectToScene(b,scene);
                var first=a.AddComponent<Rigidbody2D>();
                var second=b.AddComponent<Rigidbody2D>();
                var circle=a.AddComponent<CircleCollider2D>();
                var box=a.AddComponent<BoxCollider2D>();
                var capsule=b.AddComponent<CapsuleCollider2D>();
                var link=a.AddComponent<RelativeJoint2D>();
                link.connectedBody=second;
                Directory.CreateDirectory(data);
                PackedVersion(Path.Combine(data,"globalgamemanagers.assets"),format,(1,1,w=>w.Write(0)));
                // GameObject, Transform and component orders are independent.
                // A null script pointer must leave all other ranks intact.
                PackedVersion(level,format,
                    (1,1,w=>ObjectRecord(w,"Carrier",7,88,42,50,71,28)),
                    (2,1,w=>ObjectRecord(w,"Payload",5,84,53)),
                    (7,4,w=>TransformRecord(w,1,0)),(5,4,w=>TransformRecord(w,2,0)),
                    (88,114,w=>{Pointer(w,1);w.Write(1);Pointer(w,0);}),
                    (42,50,w=>Pointer(w,1)),(84,50,w=>Pointer(w,2)),
                    (50,58,w=>Pointer(w,1)),(71,61,w=>Pointer(w,1)),
                    (53,70,w=>Pointer(w,2)),(28,254,w=>Pointer(w,1)));
                var report=new BuildReport();
                var player=new PlayerOrder();
                player.Read(Path.Combine(folder,"Player.exe"),new[]{scene.path},report);
                var ranks=player.Resolve(scene);
                Assert.AreEqual(6,ranks.Count);
                Assert.AreEqual(28,ranks[link]);
                Assert.AreEqual(53,ranks[capsule]);
                Assert.AreEqual(71,ranks[box]);
                var one=new JObject();var two=new JObject();var joint=new JObject();
                var c=new JObject{{"proxyOrder",2},{"attachment",1}};var d=new JObject{{"proxyOrder",1},{"attachment",0}};
                var e=new JObject();
                bool Apply()=>SceneCompiler.RegistrationSequence2D(
                    new (Component,JObject)[]{(second,two),(first,one),(link,joint)},
                    new (Collider2D,JObject)[]{(box,d),(circle,c),(capsule,e)},player,report);
                Assert.IsTrue(Apply());
                Assert.IsEmpty(report.issues);
                Assert.AreEqual(6,report.playerRankedPhysics);
                Assert.AreEqual(1,(int)joint["solverOrder"]);
                Assert.AreEqual(2,(int)one["solverOrder"]);
                Assert.AreEqual(3,(int)two["solverOrder"]);
                Assert.AreEqual(1,(int)c["proxyOrder"]);
                Assert.AreEqual(2,(int)d["proxyOrder"]);
                Assert.AreEqual(0,(int)c["attachment"]);
                Assert.AreEqual(1,(int)d["attachment"]);
                Assert.IsNull(e["proxyOrder"]);
                Assert.AreEqual(1,(int)e["loadOrder"]);
                Assert.AreEqual(2,(int)c["loadOrder"]);
                Assert.AreEqual(2,(int)d["loadOrder"]);
                b.name="Renamed while building";
                one["solverOrder"]=100;
                d.Remove("loadOrder");
                Assert.IsFalse(Apply());
                Assert.AreEqual("PS350",report.issues.Single().code);
                Assert.AreEqual(6,report.playerRankedPhysics);
                Assert.AreEqual(100,(int)one["solverOrder"]);
                Assert.IsNull(d["loadOrder"]);
            }finally{
                EditorSceneManager.ClosePreviewScene(scene);
                if(Directory.Exists(folder))Directory.Delete(folder,true);
            }
        }

        [TestCase(25,0,0)]
        [TestCase(27,0,0)]
        [TestCase(26,2,0)]
        [TestCase(26,1,37)]
        public void UnknownLayoutOrInvalidScriptPointerFallsBack(int format,int file,int script)
        {
            string folder=Path.Combine(Path.GetTempPath(),"PolySpecs-"+Guid.NewGuid().ToString("N"));
            string data=Path.Combine(folder,"Player_Data");
            var scene=EditorSceneManager.NewPreviewScene();
            try{
                Directory.CreateDirectory(data);
                Packed(Path.Combine(data,"globalgamemanagers.assets"),(1,1,w=>w.Write(0)));
                PackedVersion(Path.Combine(data,"level0"),format,
                    (1,1,w=>ObjectRecord(w,"Root",2,3)),(2,4,w=>TransformRecord(w,1,0)),
                    (3,114,w=>{Pointer(w,1);w.Write(1);Pointer(w,script,file);}));
                var report=new BuildReport();
                var player=new PlayerOrder();
                player.Read(Path.Combine(folder,"Player.exe"),new[]{scene.path},report);
                Assert.IsNull(player.Resolve(scene));
                Assert.AreEqual("PS350",report.issues.Single().code);
            }finally{
                EditorSceneManager.ClosePreviewScene(scene);
                if(Directory.Exists(folder))Directory.Delete(folder,true);
            }
        }

        [Test]
        public void PlayerRanksFollowReferencesEvenWithRepeatedNamesAndAReversedObjectTable()
        {
            string folder=Path.Combine(Path.GetTempPath(),"PolySpecs-"+Guid.NewGuid().ToString("N"));
            string data=Path.Combine(folder,"Player_Data"),level=Path.Combine(data,"level0");
            var scene=EditorSceneManager.NewPreviewScene();
            try{
                var root=new GameObject("Root");
                SceneManager.MoveGameObjectToScene(root,scene);
                PolyIgnore Child(){
                    var child=new GameObject("同名");
                    SceneManager.MoveGameObjectToScene(child,scene);
                    child.transform.SetParent(root.transform,false);
                    return child.AddComponent<PolyIgnore>();
                }
                var a=Child();var b=Child();
                var body=a.gameObject.AddComponent<Rigidbody>();
                var box=a.gameObject.AddComponent<BoxCollider>();
                var joint=a.gameObject.AddComponent<CharacterJoint>();
                var other=b.gameObject.AddComponent<Rigidbody>();
                joint.connectedBody=other;
                Directory.CreateDirectory(data);
                Packed(Path.Combine(data,"globalgamemanagers.assets"),(42,115,w=>{
                    var t=typeof(PolyIgnore);
                    Name(w,t.Name);w.Write(new byte[20]);
                    Name(w,t.Name);Name(w,t.Namespace);Name(w,t.Assembly.GetName().Name);
                }));
                Packed(level,
                    (1,1,w=>ObjectRecord(w,"Root",4)),
                    (2,1,w=>ObjectRecord(w,"同名",5,80,92,35,44)),
                    (3,1,w=>ObjectRecord(w,"同名",6,17,10)),
                    (4,4,w=>TransformRecord(w,1,0,5,6)),
                    (5,4,w=>TransformRecord(w,2,4)),
                    (6,4,w=>TransformRecord(w,3,4)),
                    (92,54,w=>Pointer(w,2)),
                    (35,65,w=>Pointer(w,2)),
                    (44,144,w=>Pointer(w,2)),
                    (10,54,w=>Pointer(w,3)),
                    (17,114,w=>{Pointer(w,3);w.Write(1);Pointer(w,42,1);}),
                    (80,114,w=>{Pointer(w,2);w.Write(1);Pointer(w,42,1);}));
                var player=new PlayerOrder();
                var report=new BuildReport();
                var app=Path.Combine(folder,"Player.exe");
                player.Read(app,new[]{scene.path},report);
                Assert.IsEmpty(report.issues);
                var ranks=player.Resolve(scene);
                Assert.AreEqual(80,ranks[a]);
                Assert.AreEqual(17,ranks[b]);
                Assert.AreEqual(92,ranks[body]);
                Assert.AreEqual(10,ranks[other]);
                Assert.AreEqual(35,ranks[box]);
                Assert.AreEqual(44,ranks[joint]);
                SceneManager.MoveGameObjectToScene(new GameObject("Root"),scene);
                Assert.IsEmpty(player.Resolve(scene),"An ambiguous root must not inherit another object's rank.");
                var original=File.ReadAllBytes(level);
                foreach(int cut in new[]{0,12,28,64,180,original.Length-1}){
                    using(var file=File.Create(level))file.Write(original,0,cut);
                    var incomplete=new PlayerOrder();
                    var warning=new BuildReport();
                    incomplete.Read(app,new[]{scene.path},warning);
                    Assert.IsNull(incomplete.Resolve(scene));
                    Assert.AreEqual("PS350",warning.issues[0].code);
                    Assert.IsFalse(warning.Failed);
                }
            }finally{
                EditorSceneManager.ClosePreviewScene(scene);
                if(Directory.Exists(folder))Directory.Delete(folder,true);
            }
        }
    }
}
