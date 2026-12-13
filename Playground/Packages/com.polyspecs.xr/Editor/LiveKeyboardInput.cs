using System;
using PolySpecs.Editor;
using UnityEditor;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.UI;

namespace PolySpecs.XR.Editor
{
    // Only actual presses reported by XRI can initiate live typing. Do
    // not change users' prefabs or add event receivers to scene objects.
    [InitializeOnLoad]
    internal static class LiveKeyboardInput
    {
        static XRUIInputModule module;
        static Action<GameObject,SpatialSource> pressed;
        static LiveKeyboardInput()=>LiveKeyboard.Bind=Bind;
        static void Bind(EventSystem events,Action<GameObject,SpatialSource> callback)
        {
            var next=events?events.GetComponent<XRUIInputModule>():null;
            pressed=callback;
            if(next==module)return;
            if(module)module.pointerDown-=Down;
            module=next;
            if(module)module.pointerDown+=Down;
        }
        static void Down(GameObject target,PointerEventData data)
        {
            if(!module||pressed==null)return;
            var source=module.GetInteractor(data.pointerId);
            if(source is SpecsInteractor hand)pressed(target,hand.Source);
            else if(source is XRBaseInteractor stock&&stock.handedness!=InteractorHandedness.None)
                pressed(target,stock.handedness==InteractorHandedness.Left?SpatialSource.Left:SpatialSource.Right);
        }
    }
}
