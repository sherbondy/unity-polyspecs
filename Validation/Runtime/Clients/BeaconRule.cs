using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;

// A designer can lock or redirect a destination without changing the volume.
public sealed class BeaconRule : ScriptableObject, ITeleportationVolumeAnchorFilter
{
    public int destination;
    public bool locked;
    public int GetDestinationAnchorIndex(TeleportationMultiAnchorVolume area){
        if(locked||destination<0||destination>=area.anchorTransforms.Count)return -1;
        return area.anchorTransforms[destination].gameObject.activeInHierarchy?destination:-1;
    }
}
