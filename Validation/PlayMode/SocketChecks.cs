using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public class SocketChecks
    {
        [System.Serializable] class Row{public float[] values;}
        [UnityTest]
        public IEnumerator ExampleSockets()
        {
#if UNITY_EDITOR
            var path=File.ReadAllText("Builds/sockets-prefab.txt");
            Assert.IsTrue(path.StartsWith("Assets/PolySpecsSockets-")&&path.EndsWith("/Sockets.prefab"));
            var asset=UnityEditor.AssetDatabase.LoadAssetAtPath<GameObject>(path);
            var root=Object.Instantiate(asset);
            try{
                var view=root.GetComponentInChildren<SocketReadout>();
                var rows=new List<string>();
                for(int i=0;i<=9;i++){
                    view.command=i;
                    for(int k=0;k<5;k++){yield return new WaitForFixedUpdate();yield return null;}
                    Assert.AreEqual(i,view.applied);
                    var values=view.values;
                    rows.Add(JsonUtility.ToJson(new Row{values=values}));
                    Debug.Log("Socket sample "+i+" "+values[0]+" + "+values[1]);
                }
                File.WriteAllText("Builds/sockets-proof.json","["+string.Join(",",rows)+"]");
                Assert.AreEqual(3,view.values[0]);
                Assert.AreEqual(1,view.values[1]);
            }finally{
                Object.DestroyImmediate(root);
            }
#else
            Assert.Ignore("This fixture is for the standalone export comparison in the editor.");
            yield break;
#endif
        }
    }
}
