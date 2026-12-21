using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR;
using UnityEngine.XR.Hands;

// A client of public Unity APIs only. Automation controls the sensor feed
// outside this component. No game state, bones or transforms are injected.
public sealed class NodeTrial : MonoBehaviour
{
    public int count,checks,errors;
    public readonly List<XRNodeState> states=new List<XRNodeState>();
    readonly List<InputDevice> devices=new List<InputDevice>();
    readonly List<InputFeatureUsage> features=new List<InputFeatureUsage>();
    readonly List<XRHandSubsystem> providers=new List<XRHandSubsystem>();
    readonly List<Bone> fingers=new List<Bone>();
    readonly List<Bone> children=new List<Bone>();
    public int connected,disconnected,added,removed,found,lost;
    public int sides,pressed,bones,moving,poses;
    public Vector3 left,right;
    public float magnitude;
    [NonSerialized] public string failure;
    void OnEnable(){
        InputDevices.deviceConnected+=Connect;
        InputDevices.deviceDisconnected+=Disconnect;
        InputTracking.nodeAdded+=Add;
        InputTracking.nodeRemoved+=Remove;
        InputTracking.trackingAcquired+=Found;
        InputTracking.trackingLost+=Lost;
    }
    void OnDisable(){
        InputDevices.deviceConnected-=Connect;
        InputDevices.deviceDisconnected-=Disconnect;
        InputTracking.nodeAdded-=Add;
        InputTracking.nodeRemoved-=Remove;
        InputTracking.trackingAcquired-=Found;
        InputTracking.trackingLost-=Lost;
    }
    void Connect(InputDevice x){if(x.isValid&&(x.characteristics&InputDeviceCharacteristics.HandTracking)!=0)connected++;}
    void Disconnect(InputDevice x){if(!x.isValid)disconnected++;}
    bool IsHand(XRNodeState state)=>state.nodeType==XRNode.LeftHand||state.nodeType==XRNode.RightHand;
    void Add(XRNodeState n){if(IsHand(n))added++;}
    void Remove(XRNodeState n){if(IsHand(n))removed++;}
    void Found(XRNodeState n){if(IsHand(n)&&n.tracked)found++;}
    void Lost(XRNodeState n){if(IsHand(n)&&!n.tracked)lost++;}
    void Check(bool ok){
        if(!ok)throw new InvalidOperationException("Input check "+checks+" in frame "+count);
        checks++;
    }
    void Read(XRNode node,int side,XRHand hand){
        var data=InputDevices.GetDeviceAtXRNode(node);
        InputDevices.GetDevicesAtXRNode(node,devices);
        Check(devices.Count==(data.isValid?1:0));
        Check(data.isValid==hand.isTracked);
        if(!data.isValid){
            Check(!data.TryGetFeatureValue(CommonUsages.devicePosition,out Vector3 missing)&&missing==Vector3.zero);
            return;
        }
        Check(data==devices[0]&&data!=default(InputDevice));
        Check(!string.IsNullOrEmpty(data.name)&&!string.IsNullOrEmpty(data.manufacturer));
        Check(data.TryGetFeatureValue(CommonUsages.isTracked,out bool tracking)&&tracking);
        Check(data.TryGetFeatureValue(CommonUsages.trackingState,out InputTrackingState flags)&&
            (flags&(InputTrackingState.Position|InputTrackingState.Rotation))==(InputTrackingState.Position|InputTrackingState.Rotation));
        Check(data.TryGetFeatureValue(CommonUsages.devicePosition,out Vector3 position));
        Check(data.TryGetFeatureValue(CommonUsages.deviceRotation,out Quaternion rotation));
        Check(data.TryGetFeatureValue(CommonUsages.triggerButton,out bool pressedNow));
        Check(data.TryGetFeatureValue(CommonUsages.trigger,out float amount)&&amount>=0&&amount<=1);
        Check(!data.TryGetFeatureValue(CommonUsages.primary2DAxis,out Vector2 axis)&&axis==Vector2.zero);
        Check(!data.TryGetFeatureValue(CommonUsages.eyesData,out Eyes eyes));
        if(!data.TryGetHapticCapabilities(out HapticCapabilities haptics)){
            Check(!haptics.supportsImpulse&&!haptics.supportsBuffer&&haptics.bufferFrequencyHz==0&&haptics.numChannels==0);
            Check(!data.SendHapticImpulse(0,0,.01f)&&!data.SendHapticBuffer(0,new byte[0]));
        }
        Check(data.TryGetFeatureUsages(features));
        int featureCount=0;
        for(int i=0;i<features.Count;i++){
            var use=features[i];
            if(use.name!=CommonUsages.devicePosition.name)continue;
            Check(use.type==typeof(Vector3));
            var typed=use.As<Vector3>();
            Check(typed==new InputFeatureUsage<Vector3>(use.name)&&typed.Equals(CommonUsages.devicePosition));
            Check(data.TryGetFeatureValue(typed,out Vector3 repeated)&&repeated==position);
            featureCount++;
        }
        Check(featureCount==1);
        int matches=0;
        for(int i=0;i<states.Count;i++){
            var n=states[i];
            if(n.nodeType!=node)continue;
            Check(n.tracked&&n.TryGetPosition(out Vector3 point)&&point==position);
            Check(n.TryGetRotation(out Quaternion q)&&Quaternion.Angle(q,rotation)<.05f);
            bool has=data.TryGetFeatureValue(CommonUsages.deviceVelocity,out Vector3 velocity);
            Check(n.TryGetVelocity(out Vector3 speed)==has);
            if(has)Check(speed==velocity);
            matches++;
        }
        Check(matches==1);
        Check(data.TryGetFeatureValue(CommonUsages.handData,out Hand skeleton));
        Check(skeleton.TryGetRootBone(out Bone wrist));
        Check(wrist.TryGetPosition(out Vector3 root)&&root==position);
        Check(wrist.TryGetChildBones(children)&&children.Count==5);
        var joint=hand.GetJoint(XRHandJointID.Wrist);
        Check(joint.TryGetPose(out Pose pose)&&pose.position==position);
        if(joint.TryGetLinearVelocity(out Vector3 linear)){
            Check(data.TryGetFeatureValue(CommonUsages.deviceVelocity,out Vector3 v)&&linear==v);
            Check(joint.TryGetAngularVelocity(out Vector3 angular));
            Check(data.TryGetFeatureValue(CommonUsages.deviceAngularVelocity,out Vector3 rate)&&rate==angular);
            moving|=side;magnitude+=linear.magnitude;
        }
        for(int j=0;j<5;j++){
            Check(skeleton.TryGetFingerBones((HandFinger)j,fingers));
            Check(fingers.Count==(j==0?4:5));
            Bone previous=wrist;
            for(int i=0;i<fingers.Count;i++){
                var part=fingers[i];
                Check(part.TryGetParentBone(out Bone parent)&&parent==previous);
                Check(part.TryGetPosition(out Vector3 p));
                Check(part.TryGetRotation(out Quaternion q));
                if(i==0)Check(children[j]==part);
                int id=(j==0?3:7+(j-1)*5)+i;
                Check(hand.GetJoint((XRHandJointID)id).TryGetPose(out Pose other)&&other.position==p&&Quaternion.Angle(other.rotation,q)<.05f);
                previous=part;bones++;
            }
        }
        if(side==1)left=position;else right=position;
        sides|=side;if(pressedNow)pressed|=side;poses++;
    }
    void Update(){
        if(failure!=null)return;
        try{
            sides=pressed=bones=moving=poses=0;magnitude=0;
            left=right=Vector3.zero;
            InputTracking.GetNodeStates(states);
            SubsystemManager.GetSubsystems(providers);
            Check(providers.Count==1&&providers[0].running);
            Read(XRNode.LeftHand,1,providers[0].leftHand);
            Read(XRNode.RightHand,2,providers[0].rightHand);
            count++;
        }catch(Exception e){failure=e.ToString();errors++;}
    }
}
