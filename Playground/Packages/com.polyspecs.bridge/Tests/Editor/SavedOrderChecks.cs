#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Checks.Editor
{
    public sealed class SavedOrderChecks
    {
        [Test]
        public void RecordsKeepInstancesSeparateFromStrippedAliasesAndRejectAmbiguousHeaders()
        {
            var yaml="%YAML 1.1\n--- !u!1001 &11\nPrefabInstance:\n"+
                "--- !u!61 &13 stripped\nBoxCollider2D:\n  m_CorrespondingSourceObject: {fileID: -5, guid: 00}\n"+
                "  m_PrefabInstance: {fileID: 11}\n--- !u!50 &29\nRigidbody2D:\n--- !u!4 &29\nTransform:\n"+
                "--- !u!4 &31\nTransform:\n--- !u!4 &30abc\nTransform:\n";
            var records=new Dictionary<ulong,int>();
            var links=SceneCompiler.SceneComponentIds(new StringReader(yaml),false,records);
            Assert.AreEqual(1001,records[11]);
            Assert.AreEqual(0,records[29]);
            Assert.AreEqual(4,records[31]);
            Assert.AreEqual(3,records.Count);
            var source=unchecked((ulong)-5L);
            Assert.AreEqual(13UL,links[(11,source)]);
            Assert.AreEqual(source,SavedOrder.Flatten(0,source));
            Assert.AreEqual(0x7ffffffffffffff0UL,SavedOrder.Flatten(11,source));
        }

        [Test]
        public void PlanarAndRootOrderSurviveTwoNestedPrefabInstancesAndRejectNewComponents()
        {
            string name="PolySpecs-order-"+Guid.NewGuid().ToString("N");
            string folder="Assets/"+name,path=folder+"/Sample.unity";
            var previous=SceneManager.GetActiveScene();
            Scene scene=default;
            Assert.IsFalse(string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets",name)));
            try{
                File.WriteAllText(path,"%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n"+
                    "--- !u!1660057539 &9223372036854775807\nSceneRoots:\n  m_ObjectHideFlags: 0\n  m_Roots: []\n");
                AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
                scene=EditorSceneManager.OpenScene(path,OpenSceneMode.Additive);
                Assert.IsTrue(SceneManager.SetActiveScene(scene));
                var source=new GameObject("Inner");
                source.AddComponent<Rigidbody2D>();
                source.AddComponent<CircleCollider2D>();
                source.AddComponent<BoxCollider2D>();
                source.AddComponent<HingeJoint2D>();
                var inner=PrefabUtility.SaveAsPrefabAsset(source,folder+"/Inner.prefab");
                UnityEngine.Object.DestroyImmediate(source);
                var parent=new GameObject("Outer");
                var child=(GameObject)PrefabUtility.InstantiatePrefab(inner,scene);
                child.transform.SetParent(parent.transform,false);
                var outer=PrefabUtility.SaveAsPrefabAsset(parent,folder+"/Outer.prefab");
                UnityEngine.Object.DestroyImmediate(parent);
                var a=(GameObject)PrefabUtility.InstantiatePrefab(outer,scene);
                var b=(GameObject)PrefabUtility.InstantiatePrefab(outer,scene);
                var wall=new GameObject("Wall");
                wall.AddComponent<BoxCollider2D>();
                // Refer to a nested component from outside the prefab. A
                // stripped scene alias must never replace its player ID.
                var hinge=wall.AddComponent<HingeJoint2D>();
                hinge.connectedBody=b.GetComponentInChildren<Rigidbody2D>();
                Assert.IsTrue(EditorSceneManager.SaveScene(scene,path));
                var items=new[]{a,b,wall}.SelectMany(o=>o.GetComponentsInChildren<Component>(true))
                    .Where(c=>!(c is Transform)).ToArray();
                Assert.AreEqual(11,items.Length);
                var roots=new Dictionary<Transform,long>();
                var report=new BuildReport();
                var index=new SavedOrder();
                var forward=index.Planar(items,roots,report);
                Assert.NotNull(forward);
                var reversed=index.Planar(items.Reverse().ToArray(),new(),report);
                CollectionAssert.AreEqual(Enumerable.Range(1,items.Length).Select(i=>(long)i),forward.Values.OrderBy(i=>i));
                foreach(var c in items)Assert.AreEqual(forward[c],reversed[c]);
                foreach(var obj in new[]{a,b}){
                    long Rank<T>() where T:Component=>forward[obj.GetComponentInChildren<T>()];
                    Assert.Less(Rank<Rigidbody2D>(),Rank<CircleCollider2D>());
                    Assert.Less(Rank<CircleCollider2D>(),Rank<BoxCollider2D>());
                    Assert.Less(Rank<BoxCollider2D>(),Rank<HingeJoint2D>());
                }
                var nodes=new[]{wall.transform,a.transform,b.transform};
                CollectionAssert.AreEqual(nodes.OrderBy(t=>roots[t]),index.Roots(scene,nodes,null,report));
                Assert.AreEqual(3,roots.Count);
                var original=a.transform.GetSiblingIndex();
                a.transform.SetAsLastSibling();
                var reordered=new SavedOrder().Planar(items,new(),report);
                foreach(var c in items)Assert.AreEqual(forward[c],reordered[c]);
                a.transform.SetSiblingIndex(original);
                var fresh=wall.AddComponent<CircleCollider2D>();
                roots.Clear();
                Assert.IsNull(new SavedOrder().Planar(items.Append(fresh).ToArray(),roots,report));
                Assert.IsEmpty(roots);
                Assert.IsNull(new SavedOrder().Planar(items.Append(items[0]).ToArray(),roots,report));
                Assert.IsEmpty(roots);
                Assert.IsNull(new SavedOrder().Roots(scene,nodes.Append(new GameObject("Fresh").transform).ToArray(),null,report));
            }
            finally{
                if(previous.IsValid()&&previous.isLoaded)SceneManager.SetActiveScene(previous);
                if(scene.IsValid()&&scene.isLoaded)EditorSceneManager.CloseScene(scene,true);
                AssetDatabase.DeleteAsset(folder);
            }
        }
    }
}
#endif
