using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.InputSystem;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using PolySpecs.XR;
using UnityEngine.XR.Interaction.Toolkit.Transformers;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public class XriChecks
    {
        GameObject root;
        readonly List<GameObject> fixtures=new List<GameObject>();
        PolyHands driver;
        XRInteractionManager manager;
        SpecsInteractor right;
        static readonly Vector3 center=new Vector3(0,0,1);
        const SpatialSource R=SpatialSource.Right,L=SpatialSource.Left;
        GameObject Spawn(string name){
            var go=new GameObject(name);go.transform.SetParent(root.transform,false);fixtures.Add(go);return go;
        }
        SpecsInteractor AddHand(SpatialSource side)
        {
            var go=Spawn(side.ToString());go.SetActive(false);
            var interactor=go.AddComponent<SpecsInteractor>();
            interactor.source=side;interactor.interactionManager=manager;go.SetActive(true);
            return interactor;
        }
        XRGrabInteractable MakeGrab()
        {
            var go=Spawn("Grab");go.transform.position=center;
            go.AddComponent<BoxCollider>().size=Vector3.one*.16f;
            var body=go.AddComponent<Rigidbody>();body.useGravity=false;body.isKinematic=true;
            var grab=go.AddComponent<XRGrabInteractable>();grab.interactionManager=manager;
            grab.movementType=XRBaseInteractable.MovementType.Instantaneous;
            grab.attachEaseInTime=0;grab.throwOnDetach=false;
            grab.useDynamicAttach=true;grab.snapToColliderVolume=false;grab.retainTransformParent=false;
            return grab;
        }
        static void Sample(SpatialSource side,Vector3 fingertip,bool select,Vector3 rayTarget,Fingers curled=Fingers.None)
        {
            var frame=new Pose[SpecsHands.JointCount];
            for(int i=0;i<frame.Length;i++)frame[i]=new Pose(fingertip-Vector3.forward*.11f,Quaternion.identity);
            for(int d=0;d<5;d++)
            {
                int tip=5+d*5;
                bool curl=(((int)curled>>d)&1)!=0;
                for(int k=0;k<4;k++){
                    Vector3 delta=Vector3.forward*(.02f*(k-3));
                    if(curl&&k>=2)delta=Vector3.forward*(.02f*(2-k-2))+Vector3.up*.02f;
                    frame[tip-3+k]=new Pose(fingertip+delta,Quaternion.identity);
                }
            }
            SpecsHands.Submit(side,frame);
            SpatialInput.Submit(side,SpatialMode.Ray,new Vector2(.5f,.5f),new Ray(Vector3.zero,rayTarget),
                rayTarget,Quaternion.identity,null,select,select?1:0);
        }
        [SetUp] public void Begin()
        {
            SpatialInput.Reset();
            root=new GameObject("Interaction fixture");
            manager=Spawn("Manager").AddComponent<XRInteractionManager>();
            driver=Spawn("Hands").AddComponent<PolyHands>();
            right=AddHand(R);
        }
        [TearDown] public void End()
        {
            // XRI unparents a grabbed rigidbody. Destroy every test object even
            // when cancellation or a failed assertion leaves a hand selecting.
            for(int i=fixtures.Count-1;i>=0;i--)if(fixtures[i])Object.DestroyImmediate(fixtures[i]);
            fixtures.Clear();
            Object.DestroyImmediate(root);SpatialInput.Reset();
        }
        [UnityTest] public IEnumerator RealProviderExposesTrackerJointsAndTrackingLoss()
        {
            var systems=new List<XRHandSubsystem>();
            SubsystemManager.GetSubsystems(systems);
            Assert.That(systems,Does.Contain(driver.Subsystem));
            Assert.IsTrue(driver.Subsystem.running);
            Sample(R,center,false,center);
            yield return null;yield return null;
            var hand=driver.Subsystem.rightHand;
            Assert.IsTrue(hand.isTracked);Assert.IsFalse(driver.Subsystem.leftHand.isTracked);
            Assert.IsTrue(hand.GetJoint(XRHandJointID.IndexTip).TryGetPose(out var pose));
            Assert.That(pose.position,Is.EqualTo(center));
            SpatialInput.Cancel(R);yield return null;yield return null;
            Assert.IsFalse(driver.Subsystem.rightHand.isTracked);
        }
        [UnityTest] public IEnumerator XRHandDeviceFeedsStandardInputActionsForBothSides()
        {
            using var pinch=new InputAction("Pinch",InputActionType.Button,"<XRHandDevice>{RightHand}/pinchTouched");
            using var position=new InputAction("Poke",InputActionType.Value,"<XRHandDevice>{LeftHand}/pokePosition");
            pinch.Enable();position.Enable();
            var other=center+Vector3.left*.4f;
            Sample(R,center,true,center);Sample(L,other,false,other);
            for(int i=0;i<6;i++)yield return null;
            Assert.IsNotNull(XRHandDevice.rightHand);
            Assert.IsNotNull(XRHandDevice.leftHand);
            Assert.AreEqual(1,pinch.controls.Count);
            Assert.AreEqual(1,position.controls.Count);
            Assert.IsTrue(pinch.IsPressed());
            Assert.AreEqual(other,position.ReadValue<Vector3>());
            Assert.IsTrue(XRHandDevice.rightHand.pinchTouched.isPressed);
            Assert.IsFalse(XRHandDevice.leftHand.pinchTouched.isPressed);
            Sample(R,center,false,center);
            for(int i=0;i<4;i++)yield return null;
            Assert.IsFalse(pinch.IsPressed());
            SpatialInput.Cancel(L);
            for(int i=0;i<4;i++)yield return null;
            Assert.IsFalse(XRHandDevice.leftHand.pokeIsTracked.isPressed);
            driver.enabled=false;
            Assert.IsNull(XRHandDevice.rightHand);
            Assert.IsNull(XRHandDevice.leftHand);
        }
        [UnityTest] public IEnumerator SubsystemAndTrackingEventsDeliverJointsAndUnsubscribeCleanly()
        {
            var tracker=Spawn("Events").AddComponent<XRHandTrackingEvents>();
            tracker.handedness=Handedness.Right;
            var go=Spawn("Listeners");go.SetActive(false);
            var probe=go.AddComponent<HandEventsProbe>();
            probe.tracker=tracker;probe.driver=driver;probe.grab=MakeGrab();
            go.SetActive(true);yield return null;yield return null;
            int restore=probe.losses;
            Sample(R,center,false,center);yield return null;yield return null;yield return null;
            Assert.AreEqual(1,probe.acquired);Assert.AreEqual(1,probe.acquisitions);
            Assert.IsTrue(probe.tracked);Assert.AreEqual(center,probe.tip);
            Assert.AreEqual(probe.updates,probe.poses);Assert.AreEqual(probe.events,probe.poses);
            Assert.Greater(probe.events,0);
            SpatialInput.Cancel(R);yield return null;yield return null;
            Assert.AreEqual(1,probe.lost);Assert.AreEqual(restore+1,probe.losses);Assert.IsFalse(probe.tracked);
            probe.enabled=false;
            int count=probe.events;
            Sample(R,center,false,center);yield return null;yield return null;
            Assert.AreEqual(1,probe.acquired);Assert.AreEqual(count,probe.events);
            probe.enabled=true;yield return null;yield return null;
            Assert.Greater(probe.events,count);
            Assert.AreEqual(probe.updates,probe.poses);Assert.AreEqual(probe.events,probe.poses);
        }
        [UnityTest] public IEnumerator DirectSelectionMovesAndReleasesRealGrab()
        {
            var grab=MakeGrab();
            int enters=0,exits=0;
            grab.selectEntered.AddListener(e=>enters++);
            grab.selectExited.AddListener(e=>exits++);
            Sample(R,center,false,Vector3.right);
            yield return null;yield return null;
            Assert.IsTrue(grab.isHovered);Assert.IsTrue(right.IsDirect);
            Sample(R,center,true,Vector3.right);yield return null;yield return null;
            Assert.IsTrue(grab.isSelected);Assert.AreEqual(1,enters);
            Sample(R,center+Vector3.right*.2f,true,Vector3.right);
            yield return null;yield return null;
            Assert.That(grab.transform.position.x,Is.EqualTo(.2f).Within(.01f));
            Sample(R,center+Vector3.right*.2f,false,Vector3.right);
            yield return null;yield return null;
            Assert.IsFalse(grab.isSelected);Assert.AreEqual(1,exits);
        }
        [UnityTest] public IEnumerator RayGrabsPersistOffTargetAndCancelOnLostTracking()
        {
            var grab=MakeGrab();bool canceled=false;
            grab.selectExited.AddListener(e=>canceled=e.isCanceled);
            var finger=new Vector3(0,-.3f,.2f);
            Sample(R,finger,false,center);yield return null;yield return null;
            Assert.IsTrue(grab.isHovered);Assert.IsFalse(right.IsDirect);
            Sample(R,finger,true,center);yield return null;yield return null;
            Assert.IsTrue(grab.isSelected);
            Sample(R,finger,true,center+Vector3.right*.5f);yield return null;yield return null;
            Assert.Greater(grab.transform.position.x,.3f);
            SpatialInput.Cancel(R);yield return null;yield return null;
            Assert.IsFalse(grab.isSelected);Assert.IsTrue(canceled);
        }
        [UnityTest] public IEnumerator TwoIndependentHandsRespectMultipleSelectAndPartialRelease()
        {
            var left=AddHand(L);
            var grab=MakeGrab();grab.selectMode=InteractableSelectMode.Multiple;grab.trackScale=true;
            var transformer=grab.gameObject.AddComponent<XRGeneralGrabTransformer>();
            transformer.allowTwoHandedScaling=true;transformer.thresholdMoveRatioForScale=.01f;
            grab.AddMultipleGrabTransformer(transformer);
            var a=center+Vector3.left*.05f;var b=center+Vector3.right*.05f;
            Sample(L,a,false,center);Sample(R,b,false,center);yield return null;yield return null;
            Sample(R,b,true,center);yield return null;yield return null;
            Sample(L,a,true,center);yield return null;yield return null;
            Assert.AreEqual(2,grab.interactorsSelecting.Count);
            Sample(L,center+Vector3.left*.08f,true,center);Sample(R,center+Vector3.right*.08f,true,center);
            yield return null;yield return null;
            Assert.Greater(grab.transform.localScale.x,1.1f);
            Sample(L,a,false,center);yield return null;yield return null;
            Assert.AreEqual(1,grab.interactorsSelecting.Count);
            Assert.IsTrue(right.hasSelection);Assert.IsFalse(left.hasSelection);
            Sample(R,b,false,center);yield return null;yield return null;
            Assert.IsFalse(grab.isSelected);
        }
        [UnityTest] public IEnumerator FingerPressActivatesSimpleInteractableWithoutPinch()
        {
            var go=Spawn("Control");go.transform.position=center;
            go.AddComponent<BoxCollider>().size=Vector3.one*.16f;
            var button=go.AddComponent<XRSimpleInteractable>();button.interactionManager=manager;
            Sample(R,center,false,Vector3.right);yield return null;yield return null;
            Assert.IsTrue(button.isSelected);
            Sample(R,center+Vector3.up*.15f,false,Vector3.right);yield return null;yield return null;
            Assert.IsFalse(button.isSelected);
        }
        [UnityTest] public IEnumerator GestureSelectAndActivateAreIndependentAndBalancedDuringLoss()
        {
            var left=AddHand(L);
            var grab=MakeGrab();grab.selectMode=InteractableSelectMode.Multiple;
            var grip=right.gameObject.AddComponent<SpecsGesture>();
            grip.extended=Fingers.None;grip.curled=Fingers.Little;grip.holdSeconds=grip.releaseSeconds=0;
            var action=right.gameObject.AddComponent<SpecsGesture>();
            action.extended=Fingers.None;action.curled=Fingers.Ring;
            action.holdSeconds=action.releaseSeconds=0;
            action.distances=new[]{new JointDistance{first=HandJoint.ThumbTip,second=HandJoint.MiddleTip,maximum=.012f}};
            right.selectionGesture=grip;right.activationGesture=action;
            int on=0,off=0;
            grab.activated.AddListener(e=>{Assert.AreSame(right,e.interactorObject);Assert.AreSame(grab,e.interactableObject);on++;});
            grab.deactivated.AddListener(e=>{Assert.AreSame(right,e.interactorObject);off++;});
            Sample(L,center+Vector3.left*.03f,true,center);
            Sample(R,center+Vector3.right*.03f,true,center);
            yield return null;yield return null;
            Assert.IsTrue(left.hasSelection);Assert.IsFalse(right.hasSelection);
            Sample(R,center+Vector3.right*.03f,false,center,Fingers.Little);
            yield return null;yield return null;
            Assert.IsTrue(right.hasSelection);Assert.AreEqual(0,on);
            Sample(R,center+Vector3.right*.03f,false,center,Fingers.Little|Fingers.Ring);
            yield return null;yield return null;
            Assert.IsTrue(right.IsActivating);Assert.AreEqual(1,on);Assert.AreEqual(0,off);
            var targets=new List<IXRActivateInteractable>();
            right.GetActivateTargets(targets);Assert.AreSame(grab,targets[0]);
            SpatialInput.Cancel(R);yield return null;yield return null;
            Assert.AreEqual(1,off);Assert.IsFalse(right.IsActivating);
            Assert.IsTrue(left.hasSelection);Assert.IsFalse(right.hasSelection);
            Sample(R,center+Vector3.right*.03f,false,center);
            yield return null;
            Assert.AreEqual(1,on);Assert.AreEqual(1,off);
        }
        Button Panel()
        {
            var camera=Spawn("UI camera").AddComponent<Camera>();
            camera.nearClipPlane=.01f;
            var events=Spawn("EventSystem");
            events.AddComponent<EventSystem>();
            var module=events.AddComponent<XRUIInputModule>();
            module.enableMouseInput=false;module.enableTouchInput=false;module.enableXRInput=true;
            var canvas=Spawn("World controls").AddComponent<Canvas>();
            canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=camera;
            canvas.transform.position=center;canvas.transform.localScale=Vector3.one*.001f;
            ((RectTransform)canvas.transform).sizeDelta=new Vector2(400,200);
            canvas.gameObject.AddComponent<SpecsCanvas>();
            var obj=Spawn("Button");obj.transform.SetParent(canvas.transform,false);
            var graphic=obj.AddComponent<Image>();graphic.rectTransform.sizeDelta=new Vector2(260,120);
            var button=obj.AddComponent<Button>();button.targetGraphic=graphic;
            Canvas.ForceUpdateCanvases();
            return button;
        }
        [UnityTest] public IEnumerator TrackedUIRaySelectsAButtonOnceWithoutACollider()
        {
            var button=Panel();
            int clicks=0;button.onClick.AddListener(()=>clicks++);
            var finger=new Vector3(0,.3f,.3f);
            Sample(R,finger,false,center);
            yield return null;yield return null;yield return null;
            Assert.AreSame(button.gameObject,right.UITarget);
            Assert.IsFalse(right.IsDirectUI);
            Assert.IsTrue(right.TryGetUIModel(out var model));
            Assert.AreSame(button.gameObject,model.currentRaycast.gameObject);
            Sample(R,finger,true,center);
            yield return null;yield return null;
            Assert.AreEqual(0,clicks);
            Sample(R,finger,false,center);
            yield return null;yield return null;
            Assert.AreEqual(1,clicks);
            Sample(R,finger,true,center);
            yield return null;yield return null;
            SpatialInput.Cancel(R);yield return null;yield return null;
            Assert.AreEqual(1,clicks,"Losing a pointer must not click the button");
        }
        [UnityTest] public IEnumerator DirectPokeClicksOnRetractionAndBlocksRearGrab()
        {
            var button=Panel();
            var grab=MakeGrab();grab.transform.position=center+Vector3.forward*.4f;
            // The collider was instantiated on the UI plane. Flush the fixture's move
            // before its first query, including in batch runs without a FixedUpdate.
            Physics.SyncTransforms();
            int clicks=0;button.onClick.AddListener(()=>clicks++);
            Sample(R,center-Vector3.forward*.024f,false,center);
            yield return null;yield return null;yield return null;
            Assert.IsTrue(right.IsDirectUI);Assert.IsFalse(grab.isHovered);
            Sample(R,center-Vector3.forward*.003f,false,center);
            yield return null;yield return null;
            Assert.AreEqual(0,clicks);
            Sample(R,center-Vector3.forward*.024f,false,center);
            yield return null;yield return null;
            Assert.AreEqual(1,clicks);
            Sample(R,center*.25f,true,center);
            yield return null;yield return null;
            Assert.AreSame(button.gameObject,right.UITarget,"Moving from poke to ray must retain the front canvas");
            Assert.IsFalse(grab.isSelected);
        }
        [UnityTest] public IEnumerator ActivationWithHoverRequiresOptInAndStopsWhenHoverEnds()
        {
            var grab=MakeGrab();
            int on=0,off=0;
            grab.activated.AddListener(e=>on++);
            grab.deactivated.AddListener(e=>off++);
            Sample(R,center,false,Vector3.right);right.SetActivation(true);
            yield return null;yield return null;
            Assert.IsTrue(right.hasHover);Assert.AreEqual(0,on);
            right.allowHoveredActivate=true;
            yield return null;yield return null;
            Assert.IsTrue(right.IsActivating);Assert.AreEqual(1,on);
            Sample(R,center+Vector3.up,false,Vector3.right);
            yield return null;yield return null;
            Assert.AreEqual(1,off);Assert.IsFalse(right.IsActivating);
            Sample(R,center,false,Vector3.right);
            yield return null;yield return null;
            Assert.AreEqual(2,on);
            right.enabled=false;
            Assert.AreEqual(2,off);
        }
        [UnityTest] public IEnumerator CustomShapeUsesDwellAndReleasesOnTrackingLoss()
        {
            int recognized=0,released=0;
            var gesture=Spawn("Gesture").AddComponent<SpecsGesture>();
            gesture.entered.AddListener(()=>recognized++);gesture.exited.AddListener(()=>released++);
            gesture.holdSeconds=.05f;
            Sample(R,center,false,center,Fingers.Ring|Fingers.Little);
            Assert.IsTrue(SpecsHands.Matches(R,Fingers.Index|Fingers.Middle,Fingers.Ring|Fingers.Little));
            yield return new WaitForSecondsRealtime(.12f);yield return null;
            Assert.IsTrue(gesture.Recognized);Assert.AreEqual(1,recognized);
            SpatialInput.Cancel(R);yield return null;yield return null;
            Assert.IsFalse(gesture.Recognized);Assert.AreEqual(1,released);
        }
    }
}
