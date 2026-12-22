using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;

public sealed class BeaconView : MonoBehaviour, IXRCustomReticleProvider
{
    public GameObject instance;
    public int attached,removed;
    public bool AttachCustomReticle(GameObject value){
        instance=value;attached++;
        return true;
    }
    public bool RemoveCustomReticle(){
        instance=null;removed++;
        return true;
    }
}
