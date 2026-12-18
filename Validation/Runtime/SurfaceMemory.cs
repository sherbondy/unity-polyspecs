using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.XR.ARSubsystems;

// Limit unsafe code to this private assembly. No native object addresses
// are supplied. Records and keys live only for the duration of each copy.
public static class SurfaceMemory
{
    public static unsafe bool Check(BoundedPlane source)
    {
        var id=source.trackableId;
        var prior=new TrackableId(0x123456789ABUL,0x77888888UL);
        var fallback=BoundedPlane.defaultValue;
        using(var full=new TrackableChanges<BoundedPlane>(
            &source,1,&source,1,&prior,1,fallback,sizeof(BoundedPlane),Allocator.TempJob))
        {
            if(!full.isCreated||full.added.Length!=1||full.updated.Length!=1||full.removed.Length!=1)return false;
            if(!full.added[0].Equals(source)||full.updated[0].classifications!=source.classifications||
               full.removed[0]!=prior||full.added[0].pose!=source.pose)return false;
        }
        using(var partial=new TrackableChanges<BoundedPlane>(
            &prior,1,null,0,null,0,source,sizeof(TrackableId),Allocator.TempJob))
        {
            if(partial.added[0].trackableId!=prior||partial.added[0].pose!=source.pose||
                partial.added[0].size!=source.size||partial.added[0].classifications!=source.classifications)
                return false;
        }
        var session=new Guid("b1d4a767-11ab-49b6-9420-146d71543134");
        var sample=new XRAnchor(id,source.pose,TrackingState.Tracking,IntPtr.Zero,session,prior);
        using(var anchors=new TrackableChanges<XRAnchor>(
            &sample,1,null,0,&id,1,XRAnchor.defaultValue,sizeof(XRAnchor),Allocator.TempJob))
        {
            var anchor=anchors.added[0];
            if(anchor.sessionId!=session||anchor.trackableId!=id||anchor.parentId!=prior||
               anchor.pose!=source.pose||anchors.removed[0]!=id)return false;
        }
        return true;
    }
}
