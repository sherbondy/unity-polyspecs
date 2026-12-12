using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

namespace PolySpecs.XR
{
    /// <summary>Which targets a PolySpecs interactor can acquire.</summary>
    public enum TargetMode { NearAndFar, DirectOnly, RayOnly, PokeOnly }

    /// <summary>An XRI interactor driven by a SPECS hand or screen touch. Index contact takes priority over the ray.</summary>
    [AddComponentMenu("PolySpecs/XRI Interactor")]
    public sealed partial class SpecsInteractor : XRBaseInteractor, IXRActivateInteractor
    {
        public SpatialSource source=SpatialSource.Right;
        public TargetMode targeting=TargetMode.NearAndFar;
        [Min(.001f)] public float directRadius=.035f;
        [Min(0)] public float pokeRadius=.008f;
        [Min(.01f)] public float rayDistance=12;
        public LayerMask physicsMask=Physics.DefaultRaycastLayers;
        [Tooltip("Press simple interactables with the index finger without pinching. Grabs always require a press.")]
        public bool pokeButtons=true;

        [Tooltip("Replace pinch selection with this same-hand gesture. Contact still presses simple buttons when poking is enabled.")]
        public SpecsGesture selectionGesture;
        [Tooltip("Send activated and deactivated events with a separate gesture, for example a closed fist.")]
        public SpecsGesture activationGesture;
        [Tooltip("Allow activation on a hovered target when no object is selected.")]
        public bool allowHoveredActivate;
        IXRActivateInteractable activated;
        readonly Collider[] nearby=new Collider[64];
        bool activationInput;
        int activateFrame=-1,deactivateFrame=-1;
        /// <summary>Whether this interactor sent XRI activation this frame.</summary>
        public bool shouldActivate=>activateFrame==Time.frameCount;
        /// <summary>Whether this interactor sent XRI deactivation this frame.</summary>
        public bool shouldDeactivate=>deactivateFrame==Time.frameCount;
        /// <summary>The interactable held by the secondary input. Selection and activation are independent.</summary>
        public bool IsActivating=>activated!=null;
        /// <summary>Drive activation from game code. Loss of tracking clears the request.</summary>
        public void SetActivation(bool pressed)=>activationInput=pressed;
        IXRInteractable target;
        SpatialPointer pointer;
        float reach;
        bool press,near,poke;
        /// <summary>The spatial input channel supplying this interactor.</summary>
        public SpatialSource Source=>source;
        /// <summary>True when the current targeting mode allows a free ray.</summary>
        public bool CanAimFar=>targeting==TargetMode.NearAndFar||targeting==TargetMode.RayOnly;
        /// <summary>Current XRI or UI press, including contact and gesture selection.</summary>
        public bool IsPressed=>isActiveAndEnabled&&pointer.Tracked&&!pointer.Canceled&&(uiCaptured||press&&allowSelect);
        /// <summary>Get the resolved XRI attach pose or Canvas hit in world coordinates.
        /// Returns false on a miss. During a far drag the original reach is preserved.</summary>
        public bool TryGetAimPoint(out Vector3 point)
        {
            point=Vector3.zero;
            if(!isActiveAndEnabled||!pointer.Tracked||pointer.Canceled)return false;
            if(target!=null&&target.transform){
                var attach=GetAttachTransform(target);
                if(!attach)return false;
                point=attach.position;return true;
            }
            if(!uiTarget)return false;
            point=uiDirect?uiRay.GetPoint(.05f):pointer.Ray.GetPoint(uiDepth);
            return true;
        }
        /// <summary>The current target is in fingertip range, or a near selection is being held.</summary>
        public bool IsDirect=>near;
        /// <summary>The object that would receive the next selection.</summary>
        public GameObject Target=>target?.transform?target.transform.gameObject:null;
        public override bool isHoverActive=>pointer.Tracked&&!pointer.Canceled&&base.isHoverActive;
        public override bool isSelectActive=>pointer.Tracked&&!pointer.Canceled&&press;

        protected override void Awake()
        {
            base.Awake();
            keepSelectedTargetValid=true;
            handedness=source==SpatialSource.Left?InteractorHandedness.Left:source==SpatialSource.Right?InteractorHandedness.Right:InteractorHandedness.None;
        }
        public override bool CanSelect(IXRSelectInteractable interactable)
        {
            if(hasSelection&&!ReferenceEquals(firstInteractableSelected,interactable))return false;
            return base.CanSelect(interactable);
        }
        public override void GetValidTargets(List<IXRInteractable> targets)
        {
            targets.Clear();
            if(target!=null&&target.transform)targets.Add(target);
        }
        bool Candidate(Collider collider,out IXRInteractable candidate)
        {
            candidate=null;
            return collider&&interactionManager&&interactionManager.TryGetInteractableForCollider(collider,out candidate)
                &&(candidate.interactionLayers.value&interactionLayers.value)!=0;
        }
        IXRActivateInteractable ActivationTarget()
        {
            if(hasSelection)return firstInteractableSelected as IXRActivateInteractable;
            return allowHoveredActivate&&hasHover?interactablesHovered[0] as IXRActivateInteractable:null;
        }
        /// <inheritdoc/>
        public void GetActivateTargets(List<IXRActivateInteractable> targets)
        {
            targets.Clear();
            var candidate=ActivationTarget();
            if(candidate!=null)targets.Add(candidate);
        }
        void ChangeActivation(IXRActivateInteractable next)
        {
            if(ReferenceEquals(activated,next))return;
            var previous=activated;
            activated=null;
            if(previous!=null&&previous.transform)
            {
                deactivateFrame=Time.frameCount;
                previous.OnDeactivated(new DeactivateEventArgs{interactorObject=this,interactableObject=previous});
            }
            if(next==null||!next.transform||!isActiveAndEnabled||!ReferenceEquals(next,ActivationTarget()))return;
            activated=next;
            activateFrame=Time.frameCount;
            next.OnActivated(new ActivateEventArgs{interactorObject=this,interactableObject=next});
        }
        /// <inheritdoc/>
        public override void ProcessInteractor(XRInteractionUpdateOrder.UpdatePhase phase)
        {
            base.ProcessInteractor(phase);
            if(phase!=XRInteractionUpdateOrder.UpdatePhase.Dynamic)return;
            bool request=activationInput||activationGesture&&activationGesture.Recognized;
            ChangeActivation(request&&pointer.Tracked&&!pointer.Canceled?ActivationTarget():null);
        }
        protected override void OnSelectExiting(SelectExitEventArgs args)
        {
            if(ReferenceEquals(activated,args.interactableObject))ChangeActivation(null);
            base.OnSelectExiting(args);
        }
        protected override void OnHoverExiting(HoverExitEventArgs args)
        {
            if(!hasSelection&&ReferenceEquals(activated,args.interactableObject))ChangeActivation(null);
            base.OnHoverExiting(args);
        }
        protected override void OnDisable()
        {
            UnregisterUI();
            pointer=default;target=null;near=poke=press=false;
            activationInput=false;
            ChangeActivation(null);
            base.OnDisable();
        }
        /// <summary>Refresh the attach pose and target before the XRI manager evaluates hover and selection.</summary>
        public override void PreprocessInteractor(XRInteractionUpdateOrder.UpdatePhase phase)
        {
            base.PreprocessInteractor(phase);
            if(phase!=XRInteractionUpdateOrder.UpdatePhase.Dynamic)return;
            pointer=SpatialInput.Get(source);
            bool tracked=pointer.Tracked&&!pointer.Canceled;
            SampleUI(tracked);
            target=null;press=false;
            if(!tracked)
            {
                near=poke=activationInput=false;
                ChangeActivation(null);
                if(hasSelection&&interactionManager)interactionManager.CancelInteractorSelection((IXRSelectInteractor)this);
                return;
            }

            bool tip=SpecsHands.TryGetPose(source,HandJoint.IndexTip,out var joint);
            bool locked=hasSelection;
            if(locked&&near&&!tip)
            {
                interactionManager.CancelInteractorSelection((IXRSelectInteractor)this);near=poke=false;return;
            }
            var rotation=pointer.Rotation;
            Vector3 position=pointer.Point;
            press=selectionGesture?selectionGesture.Recognized:pointer.Held||pointer.Down;
            if(locked){
                target=firstInteractableSelected;
                if(poke)
                {
                    bool touching=false;
                    foreach(var collider in target.colliders)
                        if(collider&&collider.enabled&&Vector3.Distance(collider.ClosestPoint(joint.position),joint.position)<=pokeRadius*1.45f)
                        {touching=true;break;}
                    press=touching;
                }
            }
            else
            {
                near=poke=false;
                if(tip&&!uiDirect&&targeting!=TargetMode.RayOnly)
                {
                    int count=Physics.OverlapSphereNonAlloc(joint.position,directRadius,nearby,physicsMask,QueryTriggerInteraction.Collide);
                    float best=float.PositiveInfinity;
                    for(int i=0;i<count;i++)
                    {
                        if(!Candidate(nearby[i],out var other))continue;
                        if(targeting==TargetMode.PokeOnly&&other is XRGrabInteractable)continue;
                        float distance=Vector3.Distance(nearby[i].ClosestPoint(joint.position),joint.position);
                        if(distance>=best)continue;
                        best=distance;target=other;
                    }
                    near=target!=null;
                    poke=near&&(pokeButtons||targeting==TargetMode.PokeOnly)&&!(target is XRGrabInteractable)&&best<=pokeRadius;
                    if(poke||targeting==TargetMode.PokeOnly)press=poke;
                }
                if(!near&&!uiDirect&&!uiCaptured&&(targeting==TargetMode.NearAndFar||targeting==TargetMode.RayOnly)&&
                   Physics.Raycast(pointer.Ray,out var hit,rayDistance,physicsMask,QueryTriggerInteraction.Collide)&&
                   hit.distance<uiDepth&&Candidate(hit.collider,out var candidate))
                {
                    target=candidate;reach=hit.distance;
                }
            }
            if(!locked&&!near&&target==null&&uiTarget)press=false;
            if(near)
            {
                position=joint.position;
                if(!poke&&SpecsHands.TryGetPose(source,HandJoint.ThumbTip,out var thumb))
                    position=(position+thumb.position)*.5f;
                if(SpecsHands.TryGetPose(source,HandJoint.Palm,out var palm))rotation=palm.rotation;
            }
            else if(target!=null)position=pointer.Ray.GetPoint(reach);
            var attach=GetAttachTransform(target);
            if(attach)attach.SetPositionAndRotation(position,rotation);
        }
    }
}
