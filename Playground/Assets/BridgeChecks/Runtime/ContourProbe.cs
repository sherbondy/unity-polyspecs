using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ContourProbe : MonoBehaviour
    {
        public PolygonCollider2D outline;
        public CompositeCollider2D merged;
        public EdgeCollider2D edge;
        public int passes;

        public void Check()
        {
            var points=new List<Vector2>();
            if(outline.pathCount==1&&outline.GetPath(0,points)==6&&outline.GetTotalPointCount()==6)passes++;
            var low=outline.transform.TransformPoint(new Vector3(-.6f,-.6f));
            var notch=outline.transform.TransformPoint(new Vector3(.6f,.6f));
            if(outline.OverlapPoint(low)&&!outline.OverlapPoint(notch))passes++;
            if(merged.GetPathPointCount(0)>=4&&merged.pathCount>0){
                var buffer=new Vector2[3];
                if(merged.GetPath(0,buffer)==3)passes++;
            }
            if(edge.edgeCount==2&&edge.pointCount==3)passes++;
            var extra=gameObject.AddComponent<PolygonCollider2D>();
            extra.offset=new Vector2(.2f,0);
            extra.SetPath(0,points);
            if(extra.OverlapPoint(transform.position+new Vector3(-.4f,-.6f)))passes++;
            extra.enabled=false;
            if(!extra.OverlapPoint(transform.position+new Vector3(-.4f,-.6f)))passes++;
        }
        void Start(){
            Check();
            if(passes==6)Debug.Log("Compound contours PASS");
            else Debug.LogError("FAIL compound contours "+passes);
        }
    }
}
