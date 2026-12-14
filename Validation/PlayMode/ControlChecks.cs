using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public class ControlChecks
    {
        [System.Serializable] public class Row
        {
            public float x,y,z;
            public bool held;
            public float[] values;
        }

        static void Frame(Vector3 tip,bool held)
        {
            var joints=new Pose[SpecsHands.JointCount];
            for(int j=0;j<joints.Length;j++)
                joints[j]=new Pose(tip-Vector3.forward*.11f,Quaternion.identity);
            for(int finger=0;finger<5;finger++)for(int i=0;i<4;i++)
                joints[2+finger*5+i]=new Pose(tip+Vector3.forward*(.02f*(i-3)),Quaternion.identity);
            SpecsHands.Submit(SpatialSource.Right,joints);
            SpatialInput.Submit(SpatialSource.Right,SpatialMode.Ray,new Vector2(.5f,.5f),
                new Ray(Vector3.zero,tip),tip,Quaternion.identity,null,held,held?1:0);
        }

        [UnityTest]
        public IEnumerator ExampleControls()
        {
            SpatialInput.Reset();
            var root=new GameObject("Rig");
            try{
                var data=ControlRig.Create(root);
                var rows=new List<string>();
                var poses=new List<Row>();
                void Add(int index,float x,float y,float z,bool held)
                {
                    poses.Add(new Row{x=(index-2.5f)*1.2f+x,y=y,z=1+z,held=held});
                }
                for(int i=0;i<6;i++){
                    Add(i,0,.19f,0,false);
                    if(i==5){
                        Add(i,0,-.06f,0,false);Add(i,0,-.13f,0,false);
                        Add(i,.18f,-.1f,0,false);Add(i,0,.12f,0,false);
                    }else{
                        Add(i,0,.16f,.2f,true);
                        Add(i,.21f,.13f,.17f,true);
                        Add(i,.26f,.08f,-.18f,true);
                        Add(i,-.19f,.1f,-.28f,true);
                        Add(i,-.18f,.22f,.26f,true);
                        Add(i,0,.22f,.1f,false);
                    }
                    Add(i,0,.8f,0,false);
                }
                yield return null;
                foreach(var row in poses){
                    for(int frame=0;frame<3;frame++){
                        Frame(new Vector3(row.x,row.y,row.z),row.held);
                        yield return null;
                    }
                    row.values=(float[])data.values.Clone();
                    rows.Add(JsonUtility.ToJson(row));
                }
                Assert.AreEqual(46,rows.Count);
                Assert.GreaterOrEqual(data.pressed,2);
                Assert.AreEqual(data.pressed,data.released);
                Assert.Greater(data.changes,0);
                Assert.Greater(data.activated,0);
                for(int i=0;i<6;i++){
                    int index=i;
                    Assert.IsTrue(poses.Exists(p=>p.values[11+index*8]==1),"hover "+i);
                    if(i<5)Assert.IsTrue(poses.Exists(p=>p.values[12+index*8]==1),"select "+i);
                }
                File.WriteAllText("Builds/controls-proof.json","["+string.Join(",",rows)+"]");
            }finally{
                Object.DestroyImmediate(root);
                SpatialInput.Reset();
            }
        }
    }
}
