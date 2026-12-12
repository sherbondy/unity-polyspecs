using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.XR.Interaction.Toolkit.UI;

namespace PolySpecs.XR
{
    public sealed partial class SpecsInteractor : IUIInteractor
    {
        [Tooltip("Use the active XR UI Input Module to operate world-space Unity UI.")]
        public bool enableUI=true;
        XRUIInputModule uiModule;
        bool uiDirect,uiPressed,uiCaptured,uiValid;
        Ray uiRay;
        float uiDepth;
        GameObject uiTarget;
        readonly List<Vector3> uiPoints=new List<Vector3>(2);
        readonly List<Vector3> noPoints=new List<Vector3>(0);
        /// <summary>Top graphic under this hand on a registered spatial Canvas.</summary>
        public GameObject UITarget=>uiTarget;
        /// <summary>True while pointing at a spatial Canvas using the tip of the index finger.</summary>
        public bool IsDirectUI=>uiDirect;
        void UnregisterUI()
        {
            if(uiModule)uiModule.UnregisterInteractor(this);
            uiModule=null;uiDirect=uiPressed=uiCaptured=uiValid=false;uiTarget=null;
        }
        void SampleUI(bool tracked)
        {
            uiTarget=null;uiValid=false;uiDepth=float.PositiveInfinity;
            if(!enableUI){if(uiModule)UnregisterUI();return;}
            var events=EventSystem.current;
            if(uiModule&&(!events||events.gameObject!=uiModule.gameObject))UnregisterUI();
            if(!uiModule&&events&&events.TryGetComponent<XRUIInputModule>(out var module)&&module.isActiveAndEnabled)
            {
                uiModule=module;module.RegisterInteractor(this);
            }
            if(!uiModule||!uiModule.isActiveAndEnabled||!tracked||hasSelection)
            {uiPressed=uiCaptured=uiDirect=false;return;}
            bool held=selectionGesture?selectionGesture.Recognized:pointer.Held||pointer.Down;
            bool wasPoke=uiDirect&&uiPressed;
            bool wasCaptured=uiCaptured;
            uiDirect=false;uiPressed=false;uiCaptured=false;
            uiRay=pointer.Ray;
            if(targeting!=TargetMode.RayOnly&&SpecsHands.TryGetPose(source,HandJoint.IndexTip,out var tip))
            {
                float best=directRadius;int depth=-1;
                foreach(var panel in SpecsCanvas.Active)
                    if(panel)panel.Query(physicsMask,true,tip.position,pointer.Ray,ref best,ref depth,ref uiTarget,ref uiRay);
                if(uiTarget)
                {
                    uiDepth=best;uiDirect=true;uiValid=true;
                    bool touch=(pokeButtons||targeting==TargetMode.PokeOnly)&&best<=pokeRadius*(wasPoke?1.45f:1);
                    uiCaptured=uiPressed=allowSelect&&(touch||targeting!=TargetMode.PokeOnly&&held);
                    return;
                }
            }
            if(targeting==TargetMode.DirectOnly||targeting==TargetMode.PokeOnly)return;
            float distance=rayDistance;int order=-1;
            foreach(var panel in SpecsCanvas.Active)
                if(panel)panel.Query(physicsMask,false,Vector3.zero,pointer.Ray,ref distance,ref order,ref uiTarget,ref uiRay);
            if(uiTarget&&distance>.0001f&&Physics.Raycast(pointer.Ray,distance-.0001f,physicsMask,QueryTriggerInteraction.Collide))
            {
                uiTarget=null;
                if(!wasCaptured)return;
            }
            if(uiTarget)uiDepth=distance;
            uiCaptured=(wasCaptured||uiTarget)&&held&&allowSelect;
            uiPressed=held&&allowSelect;uiValid=true;
        }
        /// <summary>Populate XRI's tracked pointer. For direct input a short ray passes through the fingertip projection.</summary>
        public void UpdateUIModel(ref TrackedDeviceModel model)
        {
            if(!isActiveAndEnabled||!uiValid||hasSelection||target!=null&&!uiCaptured)
            {
                // Reset(false) discards the release edge and clears the dirty
                // flag. Send an empty ray instead so the UI module cancels the
                // pending click and clears hover even with a stationary camera.
                model.select=false;model.raycastPoints=noPoints;return;
            }
            model.position=uiRay.origin;model.orientation=Quaternion.LookRotation(uiRay.direction);
            model.raycastLayerMask=physicsMask;model.select=uiPressed;model.clickOnDown=false;
            model.scrollDelta=Vector2.zero;model.interactionType=UIInteractionType.Ray;
            if(model.currentRaycast.gameObject!=uiTarget)model.raycastPoints=noPoints;
            uiPoints.Clear();
            uiPoints.Add(uiRay.origin);uiPoints.Add(uiRay.GetPoint(uiDirect?.1f:rayDistance));
            model.raycastPoints=uiPoints;
        }
        /// <summary>Read the UI pointer registered with the current EventSystem.</summary>
        public bool TryGetUIModel(out TrackedDeviceModel model)
        {
            model=default;
            return uiModule&&uiModule.GetTrackedDeviceModel(this,out model);
        }
    }
}
