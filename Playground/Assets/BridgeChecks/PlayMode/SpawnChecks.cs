using System;
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class SpawnChecks
    {
        [Serializable] class Reference { public int[] values,offsets; }
        GameObject root;
        SpawnProbe probe;
        FactoryLab lab;
        [TearDown] public void Close()
        {
            if(probe&&probe.source)Object.DestroyImmediate(probe.source);
            if(lab&&lab.actor)Object.DestroyImmediate(lab.actor);
            if(root)Object.DestroyImmediate(root);
        }
        [UnityTest] public IEnumerator RequiredBodyReceivesContactsWhileDisabled()
        {
            root=new GameObject("Loader");
            var gate=new GameObject("Gate");
            gate.transform.SetParent(root.transform,false);gate.transform.position=Vector3.down*.8f;
            var sensor=gate.AddComponent<BoxCollider2D>();sensor.isTrigger=true;sensor.size=new Vector2(3,.2f);
            var template=new GameObject("Pair");template.transform.SetParent(root.transform,false);
            template.transform.localPosition=Vector3.right*3;
            var a=template.AddComponent<SpawnToken>();a.value=27;
            var b=template.AddComponent<SpawnToken>();b.value=53;a.peer=b;b.peer=a;
            lab=root.AddComponent<FactoryLab>();lab.source=b;
            var until=Time.realtimeSinceStartup+5;
            while((!lab.body||lab.body.exited==0)&&Time.realtimeSinceStartup<until)yield return null;
            Assert.IsTrue(lab.body);
            var values=new[]{lab.before,lab.after,lab.checks,lab.body.entered,lab.body.exited,lab.body.updates};
            Directory.CreateDirectory("Builds/Tests");
            File.WriteAllText("Builds/Tests/factory-reference.json",JsonUtility.ToJson(new Reference{values=values,offsets=Array.Empty<int>()}));
            Assert.AreEqual(5,lab.checks);
            Assert.AreEqual(1,lab.body.entered);
            Assert.AreEqual(1,lab.body.exited);
            Assert.Zero(lab.body.updates);
            Assert.Less(lab.body.transform.position.y,-1.35f);
        }
        [UnityTest] public IEnumerator CompareScriptLifetimes()
        {
            root=new GameObject("Factory");
            probe=root.AddComponent<SpawnProbe>();
            float timeout=Time.realtimeSinceStartup+4;
            while(probe.offsets[3]==0){
                Assert.Less(Time.realtimeSinceStartup,timeout);
                yield return null;
            }
            var measured=new Reference{offsets=probe.offsets};
            measured.values=new int[probe.used];
            Array.Copy(probe.values,measured.values,probe.used);
            Directory.CreateDirectory("Builds/Tests");
            File.WriteAllText("Builds/Tests/spawn-reference.json",JsonUtility.ToJson(measured));
            Assert.Greater(probe.used,110);
            Assert.AreEqual(717,probe.values[probe.used-1]);
        }
    }
}
