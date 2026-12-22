using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

// A game component used in both the Inspector and runtime filter lists.
public sealed class AccessRule : MonoBehaviour, IXRHoverFilter, IXRSelectFilter, IXRInteractionStrengthFilter
{
    public bool allowHover=true,allowSelect=true;
    public float scale=1f,bias;
    public int visits,attempts;
    public bool canProcess=>isActiveAndEnabled;
    bool IXRHoverFilter.Process(IXRHoverInteractor p,IXRHoverInteractable x){
        visits++;return allowHover;
    }
    bool IXRSelectFilter.Process(IXRSelectInteractor p,IXRSelectInteractable x){
        attempts++;return allowSelect;
    }
    float IXRInteractionStrengthFilter.Process(IXRInteractor p,IXRInteractable x,float value)=>value*scale+bias;
}
