using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Configuration;
using UnityEngine.XR.Hands.ProviderImplementation;
using UnityEngine.XR.Management;
using Flags=UnityEngine.XR.Hands.XRHandSubsystem.UpdateSuccessFlags;

namespace PolySpecs.XR
{
    /// <summary>XR Hands provider for the two SPECS hand slots. Never manufactures poses for lost joints.</summary>
    public sealed class SpecsHandProvider : XRHandSubsystemProvider
    {
        public override void Start() {}
        public override void Stop() {}
        public override void Destroy() {}
        public override void GetHandLayout(NativeArray<bool> layout)
        {
            for(int i=0;i<layout.Length;i++)layout[i]=i<SpecsHands.JointCount;
        }
        static SpatialSource Slot(Handedness side)=>side==Handedness.Left?SpatialSource.Left:SpatialSource.Right;
        static bool Read(Handedness side,HandJoint joint,out Pose pose)
        {
            if(!SpecsHands.TryGetPose(Slot(side),joint,out pose))return false;
            pose=SpecsHandSubsystem.ToTrackingSpace(pose);
            return true;
        }
        static bool Fill(Handedness side,ref Pose wrist,NativeArray<XRHandJoint> joints)
        {
            bool tracked=Read(side,HandJoint.Wrist,out wrist);
            for(int i=0;i<joints.Length;i++)
            {
                var pose=Pose.identity;
                bool valid=tracked&&Read(side,(HandJoint)i,out pose);
                joints[i]=XRHandProviderUtility.CreateJoint(side,valid?XRHandJointTrackingState.Pose:XRHandJointTrackingState.None,
                    XRHandJointIDUtility.FromIndex(i),pose);
            }
            return tracked;
        }
        public override Flags TryUpdateHands(XRHandSubsystem.UpdateType type,ref Pose leftRoot,NativeArray<XRHandJoint> left,
            ref Pose rightRoot,NativeArray<XRHandJoint> right)
        {
            Flags flags=Flags.None;
            if(Fill(Handedness.Left,ref leftRoot,left))flags|=Flags.LeftHandRootPose|Flags.LeftHandJoints;
            if(Fill(Handedness.Right,ref rightRoot,right))flags|=Flags.RightHandRootPose|Flags.RightHandJoints;
            return flags;
        }
        public override bool canSurfaceCommonPoseData=>true;
        public override bool TryGetPinchPose(Handedness side,out Pose pose)
        {
            if(!Read(side,HandJoint.IndexTip,out pose)||!Read(side,HandJoint.ThumbTip,out var thumb))return false;
            pose.position=(pose.position+thumb.position)*.5f;return true;
        }
        public override bool TryGetPokePose(Handedness side,out Pose pose)=>Read(side,HandJoint.IndexTip,out pose);
        public override bool TryGetGripPose(Handedness side,out Pose pose)=>Read(side,HandJoint.Palm,out pose);
        public override bool TryGetAimPose(Handedness side,out Pose pose)
        {
            var input=SpatialInput.Get(Slot(side));
            pose=input.Tracked?SpecsHandSubsystem.ToTrackingSpace(new Pose(input.Ray.origin,Quaternion.LookRotation(input.Ray.direction))):Pose.identity;
            return input.Tracked;
        }
        public override bool TryGetPinchValue(Handedness side,out float strength)
        {
            var input=SpatialInput.Get(Slot(side));strength=input.Strength;return input.Tracked;
        }
        public override bool TryGetPinchTouchedState(Handedness side,out bool touched)
        {
            var input=SpatialInput.Get(Slot(side));touched=input.Held;return input.Tracked;
        }
        public override bool TryGetAimActivateValue(Handedness side,out float strength)=>TryGetPinchValue(side,out strength);
        public override bool TryGetAimActivatedState(Handedness side,out bool active)=>TryGetPinchTouchedState(side,out active);
        public override bool TryGetGraspValue(Handedness side,out float strength)
        {
            strength=0;
            for(int i=1;i<5;i++){
                float curl=SpecsHands.Curl(Slot(side),(Fingers)(1<<i));if(curl<0)return false;
                strength+=.25f*curl;
            }
            return true;
        }
        public override bool TryGetGraspFirmState(Handedness side,out bool grasped)
        {
            bool valid=TryGetGraspValue(side,out float strength);grasped=valid&&strength>.7f;return valid;
        }
    }

    /// <summary>Discoverable through SubsystemManager.GetSubsystems. Use PolyHands on the rig or the explicit loader.</summary>
    public sealed class SpecsHandSubsystem : XRHandSubsystem
    {
        public const string Id="PolySpecs-Hands";
        internal static Transform origin;
        // Use the package updater for EarlyUpdate, BeforeRender and the native
        // Input System XRHandDevice layout. It also removes devices on teardown.
        XRHandProviderUtility.SubsystemUpdater updater;
        protected override void OnStart()
        {
            base.OnStart();
            var configuration=handSubsystemConfiguration;
            configuration.xrHandDevicePoseSource=XRHandDevicePoseSource.CommonGestures;
            UpdateHandsConfiguration(configuration);
            updater=new XRHandProviderUtility.SubsystemUpdater(this);
            updater.Start();
        }
        protected override void OnStop()
        {
            updater?.Destroy();updater=null;
            base.OnStop();
        }
        protected override void OnDestroy()
        {
            updater?.Destroy();updater=null;
            base.OnDestroy();
        }
        internal static Pose ToTrackingSpace(Pose world)=>origin?
            new Pose(origin.InverseTransformPoint(world.position),Quaternion.Inverse(origin.rotation)*world.rotation):world;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void Register()
        {
            origin=null;
            var values=new List<XRHandSubsystemDescriptor>();
            SubsystemManager.GetSubsystemDescriptors(values);
            if(values.Exists(x=>x.id==Id))return;
            XRHandSubsystemDescriptor.Register(new XRHandSubsystemDescriptor.Cinfo {
                id=Id,providerType=typeof(SpecsHandProvider),subsystemTypeOverride=typeof(SpecsHandSubsystem),
                supportsAimPose=true,supportsAimActivateValue=true,supportsGripPose=true,supportsPinchPose=true,
                supportsPinchValue=true,supportsPokePose=true,supportsGraspValue=true});
        }
    }
}
