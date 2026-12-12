using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

namespace PolySpecs.XR
{
    /// <summary>Drive the stock XR Poke Interactor from the index tip in Unity Play Mode.
    /// The standalone runtime samples the same world-space joint before resolving contact.</summary>
    [RequireComponent(typeof(XRPokeInteractor)),DisallowMultipleComponent,DefaultExecutionOrder(-31000)]
    [AddComponentMenu("PolySpecs/XR/Drive XR Poke Interactor")]
    public sealed class SpecsPokeDriver : MonoBehaviour
    {
        XRPokeInteractor interactor;
        bool wasEnabled;
        void OnEnable(){
            interactor=GetComponent<XRPokeInteractor>();
            wasEnabled=interactor.enabled;
            interactor.enabled=false;
        }
        void OnDisable(){if(interactor)interactor.enabled=wasEnabled;}
        void Update()
        {
            var side=interactor.handedness==InteractorHandedness.Left?SpatialSource.Left:
                interactor.handedness==InteractorHandedness.Right?SpatialSource.Right:SpatialSource.Touch;
            if(!wasEnabled||!SpecsHands.IsTracked(side)||!SpecsHands.TryGetPose(side,HandJoint.IndexTip,out var pose)){
                if(interactor.enabled)interactor.enabled=false;
                return;
            }
            // Native XRI will derive velocity, hover and its UI model from the attach point.
            var anchor=interactor.attachTransform?interactor.attachTransform:interactor.transform;
            anchor.SetPositionAndRotation(pose.position,pose.rotation);
            if(!interactor.enabled)interactor.enabled=true;
        }
    }
}
