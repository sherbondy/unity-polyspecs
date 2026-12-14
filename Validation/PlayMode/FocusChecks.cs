using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public class FocusChecks
    {
        [System.Serializable] public class Row
        {
            public int left,right,action;
            public int[] values;
        }
        static void Ray(SpatialSource source,int selection)
        {
            int id=Mathf.Abs(selection);
            var point=new Vector3(id==1?-.48f:id==2?.48f:1.6f,0,2);
            bool held=selection>0;
            SpatialInput.Submit(source,SpatialMode.Ray,new Vector2(.5f,.5f),
                new Ray(Vector3.zero,point),point,Quaternion.identity,null,held,held?1:0);
        }

        [UnityTest]
        public IEnumerator PinchReleaseAndFocus()
        {
            SpatialInput.Reset();
            var root=new GameObject("Rig");
            try{
                var d=FocusRig.Create(root);
                var rows=new List<string>();
                var sequence=new List<Row>();
                void Add(int left=0,int right=0,int action=0)
                {
                    sequence.Add(new Row{left=left,right=right,action=action});
                }
                Add();Add(-1);Add(1);Add(-1);Add(0,1);Add(0,-1);Add(0,0,1);
                Add(3);Add();Add(0,3);Add();
                Add(2);Add();Add(0,2);Add();Add(0,0,2);
                Add(0,0,3);Add(2);Add();Add(0,0,4);
                for(int i=5;i<=9;i++)Add(0,0,i);
                yield return null;
                foreach(var row in sequence){
                    d.request=row.action;
                    for(int i=0;i<4;i++){
                        Ray(SpatialSource.Left,row.left);Ray(SpatialSource.Right,row.right);
                        yield return null;
                    }
                    row.values=(int[])d.values.Clone();rows.Add(JsonUtility.ToJson(row));
                }
                Directory.CreateDirectory("Builds");
                File.WriteAllText("Builds/focus-proof.json","["+string.Join(",",rows)+"]");
                Assert.AreEqual(25,rows.Count);
                Assert.AreEqual(2,sequence[5].values[4]);
                Assert.AreEqual(1,sequence[6].values[25]);
                Assert.AreEqual(1,sequence[6].values[26]);
                Assert.AreEqual(0,sequence[6].values[27]);
                Assert.AreEqual(2,sequence[14].values[1]);
                Assert.AreEqual(0,sequence[14].values[0]);
                Assert.AreEqual(0,sequence[18].values[1]);
                Assert.AreEqual(0,sequence[18].values[0]);
                Assert.AreEqual(3,d.canceled);
                Assert.AreEqual(7,d.gained);
                Assert.AreEqual(d.gained,d.lost);
                Assert.AreEqual(d.gained,d.matched);
            }finally{SpatialInput.Reset();Object.Destroy(root);}
        }
    }
}
