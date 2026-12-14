using UnityEngine;

namespace PolySpecs.Measurements
{
    // A changing ramp and a convex bumper share the same authored source
    // until the ramp receives a runtime copy. A ball lands on its last pose.
    public sealed class GraniteProbe:MonoBehaviour
    {
        public MeshCollider bed;
        public Mesh source;
        public Mesh volume;
        public Rigidbody ball;
        public MeshCollider bumper,extra;
        public Mesh platform;
        public int checks,step,moves;
        public float error;

        void Check(bool ok){if(ok)checks++;}
        void Mark(float value,float expected){
            error=Mathf.Max(error,Mathf.Abs(value-expected));
            Check(Mathf.Abs(value-expected)<.0001f);
        }
        public void Begin()
        {
            checks=step=moves=0;error=0;
            Check(bed.sharedMesh==source&&bed.GetComponent<MeshFilter>().sharedMesh==source);
            platform=Instantiate(source);
            bed.GetComponent<MeshFilter>().sharedMesh=platform;
            bed.sharedMesh=platform;
            Check(platform!=source&&bed.sharedMesh==platform&&!bed.convex);
            var ray=new Ray(new Vector3(-.31f,2,.2f),Vector3.down);
            Check(bed.Raycast(ray,out var initial,4)&&initial.triangleIndex==0);
            Mark(initial.point.y,0);
            Mark(initial.textureCoord.x,.345f);
            Mark(initial.textureCoord.y,.6f);
            var proxy=new GameObject("Proxy");
            proxy.transform.position=new Vector3(3,0,0);
            bumper=proxy.AddComponent<MeshCollider>();
            bumper.sharedMesh=volume;bumper.convex=true;
            Check(bumper.convex&&bumper.sharedMesh==volume);
            Physics.SyncTransforms();
            var test=new Ray(new Vector3(3.12f,1,.1f),Vector3.down);
            Check(bumper.Raycast(test,out var convex,3)&&convex.triangleIndex==-1);
            Mark(convex.point.y,.4f);
            bumper.convex=false;
            Check(bumper.Raycast(test,out var triangle,3)&&triangle.triangleIndex>=0);
            Mark(triangle.point.y,.4f);
            bumper.sharedMesh=null;
            Check(bumper.sharedMesh==null&&!bumper.Raycast(test,out var missing,3));
            bumper.convex=true;
            bumper.sharedMesh=volume;
            extra=Instantiate(bumper);
            extra.transform.position=new Vector3(-3,0,0);
            Physics.SyncTransforms();
            Check(extra.sharedMesh==volume&&extra.convex);
            Check(extra.Raycast(new Ray(new Vector3(-3,1,0),Vector3.down),out var other,3));
            Mark(other.point.y,.4f);
            var duplicate=new GameObject("Auto link");
            duplicate.transform.position=new Vector3(6,0,0);
            duplicate.AddComponent<MeshFilter>().sharedMesh=source;
            var surface=duplicate.AddComponent<MeshCollider>();
            Check(surface.sharedMesh==source);
            surface.sharedMesh=null;
            Physics.SyncTransforms();
            Check(surface.bounds.size==Vector3.zero);
            Check(!surface.Raycast(new Ray(new Vector3(6,3,0),Vector3.down),out var empty,5));
        }
        public void Advance()
        {
            step++;
            if(step<=16){
                var vertices=platform.vertices;
                var ray=new Ray(new Vector3(.31f,2,-.2f),Vector3.down);
                for(int i=0;i<vertices.Length;i++)vertices[i].y=step*.0125f;
                platform.vertices=vertices;
                platform.RecalculateBounds();
                // A MeshCollider retains its prior snapshot until reassigned.
                Check(bed.Raycast(ray,out var prior,4));
                Mark(prior.point.y,(step-1)*.0125f);
                bed.sharedMesh=platform;
                Check(bed.Raycast(ray,out var changed,4)&&changed.triangleIndex==1);
                Mark(changed.point.y,step*.0125f);
                Mark(changed.textureCoord.x,.655f);
                Mark(bed.bounds.center.y,step*.0125f);
                moves++;
            }
            if(step==28){
                bumper.sharedMesh=null;
                Check(extra.Raycast(new Ray(new Vector3(-3,1,0),Vector3.down),out var hit,3));
                Mark(hit.point.y,.4f);
            }
        }
        void Start(){Begin();}
        void FixedUpdate(){Advance();}
    }
}
