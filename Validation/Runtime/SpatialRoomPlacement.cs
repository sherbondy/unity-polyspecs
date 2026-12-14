using PolySpecs;
using UnityEngine;

// Map the sample's room root to a horizontal surface. Keep the authored
// initial pose when no world query is available.
public sealed class SpatialRoomPlacement : MonoBehaviour
{
    public Transform room;
    public float height;
    public bool placed;

    void Update()
    {
        var hand=SpatialInput.Get(SpatialSource.Left);
        if(placed||!hand.Down||!SpecsSurface.Available||SpecsSurface.Normal.y<.9f)return;
        var forward=Vector3.ProjectOnPlane(SpecsSurface.Point-transform.position,Vector3.up);
        if(forward.sqrMagnitude<.01f)return;
        room.SetPositionAndRotation(SpecsSurface.Point+Vector3.up*height,
            Quaternion.LookRotation(forward,Vector3.up));
        placed=true;
    }
}
