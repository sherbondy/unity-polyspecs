using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class TriggerLaneChecks
    {
        [UnityTest]
        public IEnumerator GateIdentitiesAndCallbackSteps()
        {
            var grid=new GameObject("Lanes");
            try{
                var cars=TriggerLane.Populate(grid.transform);
                for(int i=0;i<24&&!cars[0].complete;i++)yield return new WaitForFixedUpdate();
                Assert.AreEqual(128,cars.Length);
                Assert.AreEqual(4736,grid.transform.childCount);
                foreach(var car in cars){
                    Assert.IsTrue(car.complete,car.name);
                    CollectionAssert.AreEqual(new[]{2,8,2,0,258,3870,4128},new[]{car.entries,car.stays,car.exits,car.wrong,car.enterMask,car.stayMask,car.exitMask},car.name+" enter="+car.enterMask+" stay="+car.stayMask+" exit="+car.exitMask+" wrong="+car.wrong);
                }
                Debug.Log("Lanes | 4608 gates, 128 bodies, 1536 trigger callbacks PASS");
            }finally{Object.Destroy(grid);}
        }
    }
}
