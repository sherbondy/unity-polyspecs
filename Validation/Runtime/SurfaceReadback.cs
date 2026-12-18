using Unity.Collections;
using Unity.XR.CoreUtils;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

// Observe the same tabletop through the manager, lower-level provider
// and typed native buffers. The original placement script still runs.
public sealed class SurfaceReadback : MonoBehaviour
{
    public XROrigin origin;
    bool aligned;

    void OnEnable()=>origin.TrackablesParentTransformChanged+=Placed;
    void OnDisable()=>origin.TrackablesParentTransformChanged-=Placed;

    void Placed(ARTrackablesParentTransformChangedEventArgs change)
    {
        var expected=new ARTrackablesParentTransformChangedEventArgs(origin,origin.TrackablesParent);
        Check(change==expected&&change.Equals(expected)&&change.GetHashCode()==expected.GetHashCode(),32);
        Check(change.Origin==origin&&change.TrackablesParent==origin.TrackablesParent,33);
        Check(change.TrackablesParent.position==origin.Camera.transform.parent.position,34);
        Check(change.TrackablesParent.rotation==origin.Camera.transform.parent.rotation,35);
        aligned=true;
    }

    public ARPlaneManager planes;
    public ARRaycastManager rays;
    public int first, resized, gone, hits, tracked, removed;
    public int error;
    TrackableId table;
    TrackableId probe;
    NativeArray<Vector2> boundary;

    void Check(bool ok,int reason)
    {
        if(!ok&&error==0)error=reason;
    }

    void Read(BoundedPlane p,bool changed)
    {
        Check(SurfaceMemory.Check(p),31);
        Check(p.trackingState==TrackingState.Tracking&&p.alignment==PlaneAlignment.HorizontalUp,1);
        Check(p.classifications==PlaneClassifications.Table,2);
        Check(Mathf.Abs(p.width-(changed?2.76f:2.4f))<.001f&&Mathf.Abs(p.height-2.4f)<.001f,3);
        var managed=planes.GetPlane(p.trackableId);
        Check(managed&&managed.trackableId==table&&managed.size==p.size,4);
        Check(aligned&&managed.transform.parent==origin.TrackablesParent,36);
        Check(((ITrackable)p).pose==((ITrackable)managed).pose,5);
        Check(p.Equals((object)p)&&p.GetHashCode()==((object)p).GetHashCode(),6);
        p.GetCorners(out var a,out var b,out var c,out var d);
        Check(Mathf.Abs((a-b).magnitude-p.height)<.001f&&Mathf.Abs((b-c).magnitude-p.width)<.001f,7);
        planes.subsystem.GetBoundary(p.trackableId,Allocator.Persistent,ref boundary);
        Check(boundary.IsCreated&&boundary.Length==4&&managed.boundary.Length==4,8);
        var keep=boundary[0];
        boundary[0]=Vector2.one;
        Check(managed.boundary[0]==keep,9);

        var ray=new Ray(new Vector3(.31f,.1f,.16f),new Vector3(0,-.45f,1.12f));
        using(var far=rays.subsystem.Raycast(ray,TrackableType.PlaneWithinPolygon,Allocator.TempJob,2f))
        using(var close=rays.subsystem.Raycast(ray,TrackableType.Planes,Allocator.TempJob,.8f))
        using(var screen=rays.subsystem.Raycast(new Vector2(.5f,.29f),TrackableType.PlaneWithinPolygon,Allocator.TempJob))
        {
            Check(far.Length==1&&close.Length==0&&screen.Length==1,10);
            Check(far[0].trackableId==table&&screen[0].trackableId==table,11);
            Check((far[0].pose.position-new Vector3(.31f,-.35f,1.28f)).sqrMagnitude<.00001f,12);
            hits++;
        }
        if(changed)rays.subsystem.RemoveRaycast(probe);
        else{
            Check(rays.subsystem.TryAddRaycast(ray,2f,out XRRaycast r),13);
            Check(r.trackingState==TrackingState.Tracking&&r.hitTrackableId==table,14);
            probe=r.trackableId;
        }
    }

    void Update()
    {
        if(!planes.subsystem.running||!rays.subsystem.running||gone>0)return;
        using(var diff=planes.subsystem.GetChanges(Allocator.TempJob))
        {
            Check(diff.isCreated,15);
            if(diff.added.Length>0)
            {
                first+=diff.added.Length;
                table=diff.added[0].trackableId;
                using(var snapshot=TrackableChanges<BoundedPlane>.CopyFrom(diff.added,diff.updated,diff.removed,Allocator.TempJob)){
                    Check(snapshot.added[0]==diff.added[0],16);
                    Read(snapshot.added[0],false);
                }
            }
            if(diff.updated.Length>0){
                resized+=diff.updated.Length;
                Read(diff.updated[0],true);
            }
            if(diff.removed.Length>0){
                gone+=diff.removed.Length;
                Check(diff.removed[0]==table&&!planes.GetPlane(table),17);
                if(boundary.IsCreated)boundary.Dispose();
            }
        }
        using(var diff=rays.subsystem.GetChanges(Allocator.TempJob))
        {
            if(diff.added.Length>0){
                tracked+=diff.added.Length;
                Check(diff.added[0].trackableId==probe,18);
            }
            if(diff.removed.Length>0){
                removed+=diff.removed.Length;
                Check(diff.removed[0]==probe,19);
            }
        }
    }

    void OnDestroy()
    {
        if(boundary.IsCreated)boundary.Dispose();
    }
}
