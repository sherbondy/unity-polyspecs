using System;
using UnityEngine;
using UnityEngine.UI;
using Unity.XR.CoreUtils;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;

// The reticle is Unity's original MultiAnchorTeleportReticle. A scene
// authored with a shared datum and a custom filter can also switch to
// inline settings and the installed default filter at runtime.
public sealed class BeaconTrial : HallTrial
{
    public TeleportationMultiAnchorVolume volume;
    public XRInteractionManager manager;
    public XRRayInteractor left,right;
    public BeaconView blue,green;
    public BeaconRule gate;
    public Transform near,far;
    public TeleportVolumeDestinationSettingsDatum asset;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var root=new GameObject("XR Origin");
        var eye=new GameObject("Camera Offset");
        eye.transform.SetParent(root.transform,false);
        camera.orthographic=false;
        camera.transform.SetParent(eye.transform,false);
        camera.transform.localPosition=Vector3.up;
        var origin=root.AddComponent<XROrigin>();
        origin.Origin=root;origin.CameraFloorOffsetObject=eye;origin.Camera=camera;origin.CameraYOffset=0;
        manager=root.AddComponent<XRInteractionManager>();
        root.AddComponent<XRBodyTransformer>().xrOrigin=origin;
        var mediator=root.AddComponent<LocomotionMediator>();
        var travel=root.AddComponent<TeleportationProvider>();travel.mediator=mediator;
        XRRayInteractor Aim(string name,out BeaconView view){
            var obj=new GameObject(name);
            obj.transform.SetParent(eye.transform,false);
            obj.transform.localPosition=Vector3.up;
            obj.transform.localRotation=Quaternion.Euler(0,180,0);
            var ray=obj.AddComponent<XRRayInteractor>();
            ray.interactionManager=manager;
            var child=new GameObject(name+" marker channel");
            child.transform.SetParent(obj.transform,false);
            view=child.AddComponent<BeaconView>();
            return ray;
        }
        left=Aim("Blue",out blue);
        right=Aim("Green",out green);
        var region=new GameObject("Terminal");
        region.transform.position=new Vector3(0,1,4);
        region.AddComponent<BoxCollider>().isTrigger=true;
        volume=region.AddComponent<TeleportationMultiAnchorVolume>();
        volume.interactionManager=manager;
        volume.teleportationProvider=travel;
        near=new GameObject("Meadow").transform;near.position=new Vector3(1,0,2);
        far=new GameObject("Lighthouse").transform;far.position=new Vector3(-3,0,8);
        volume.anchorTransforms.Add(near);volume.anchorTransforms.Add(far);
        gate=ScriptableObject.CreateInstance<BeaconRule>();gate.destination=0;
        UnityEditor.AssetDatabase.CreateAsset(gate,assets+"/Policies.asset");
        asset=ScriptableObject.CreateInstance<TeleportVolumeDestinationSettingsDatum>();
        asset.ReadOnly=false;
        asset.Value=new TeleportVolumeDestinationSettings{pollForDestinationChange=true,destinationPollFrequency=.15f,destinationFilterObject=gate};
        UnityEditor.AssetDatabase.CreateAsset(asset,assets+"/Destinations.asset");
        volume.destinationEvaluationSettings=new TeleportVolumeDestinationSettingsDatumProperty(asset);
        var art=new GameObject("Preview",typeof(RectTransform),typeof(Canvas));
        art.GetComponent<Canvas>().renderMode=RenderMode.WorldSpace;
        art.transform.localScale=Vector3.one*.002f;
        var ring=art.AddComponent<MultiAnchorTeleportReticle>();
        var meter=new GameObject("Meter",typeof(RectTransform),typeof(Image));
        meter.transform.SetParent(art.transform,false);
        ring.timerProgressFilledImage=meter.GetComponent<Image>();
        ring.destinationIndicator=new GameObject("Travel");
        ring.destinationIndicator.transform.SetParent(art.transform,false);
        ring.potentialDestinationIndicator=new GameObject("Pending");
        ring.potentialDestinationIndicator.transform.SetParent(art.transform,false);
        volume.customReticle=UnityEditor.PrefabUtility.SaveAsPrefabAsset(art,assets+"/Aim.prefab");
        DestroyImmediate(art);
    }
#endif
    int signals;
    void Changed(TeleportationMultiAnchorVolume src){
        Check(src==volume);
        signals++;
        Add(src.destinationAnchor==null?-1:src.destinationAnchor==near?0:1);
        Add(src.destinationEvaluationProgress);
    }
    void Enter(XRRayInteractor ray)=>manager.HoverEnter((IXRHoverInteractor)ray,volume);
    void Leave(XRRayInteractor ray)=>manager.HoverExit((IXRHoverInteractor)ray,volume);
    void CheckView(BeaconView view,bool visible){
        Check(view.instance!=null&&view.instance!=volume.customReticle);
        var widget=view.instance.GetComponent<MultiAnchorTeleportReticle>();
        Check(widget!=null);
        Check(widget.timerProgressFilledImage.type==Image.Type.Filled);
        Check(widget.destinationIndicator.activeSelf==visible);
        Check(!widget.potentialDestinationIndicator.activeSelf);
        Add(widget.timerProgressFilledImage.fillAmount);Add(widget.destinationIndicator.activeSelf);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 0:
                    Check(volume.teleportationProvider.mediator.xrOrigin.Camera!=null);
                    Check(volume.destinationEvaluationSettings.Value==asset.Value);
                    Check(volume.destinationEvaluationSettings.Value.pollForDestinationChange);
                    Check(ReferenceEquals(volume.destinationEvaluationFilter,gate));
                    Check(volume.destinationEvaluationFilter.GetDestinationAnchorIndex(volume)==0);
                    Add(volume.anchorTransforms.Count);Add(volume.destinationEvaluationSettings.Value.destinationPollFrequency);
                    volume.destinationAnchorChanged+=Changed;
                    Enter(left);
                    Check(volume.destinationAnchor==near);CheckView(blue,true);
                    Enter(right);
                    Check(blue.instance!=green.instance);
                    CheckView(green,false);
                    Leave(left);Check(blue.removed==1&&green.removed==0);
                    Check(volume.destinationAnchor==near);
                    Leave(right);Check(volume.destinationAnchor==null);
                    Check(signals==3);
                    break;
                case 1:
                    gate.locked=true;
                    Enter(left);CheckView(blue,false);
                    Check(volume.destinationAnchor==null);
                    Check(volume.destinationEvaluationProgress==1);
                    Leave(left);
                    gate.locked=false;gate.destination=1;
                    Enter(right);CheckView(green,true);
                    Check(volume.GetAttachTransform(right)==far);Leave(right);
                    break;
                case 2:
                    var settings=new TeleportVolumeDestinationSettings{enableDestinationEvaluationDelay=true,destinationEvaluationDelayTime=2};
                    volume.destinationEvaluationSettings=new TeleportVolumeDestinationSettingsDatumProperty(settings);
                    Check(volume.destinationEvaluationSettings.Value==settings);
                    Check(!volume.destinationEvaluationSettings.Value.pollForDestinationChange);
                    Check(volume.destinationEvaluationFilter.GetDestinationAnchorIndex(volume)==1);
                    Enter(right);CheckView(green,false);
                    Check(volume.destinationAnchor==null&&volume.destinationEvaluationProgress==0);
                    Leave(right);settings.enableDestinationEvaluationDelay=false;
                    Enter(right);CheckView(green,true);
                    Check(volume.destinationAnchor==far);Leave(right);
                    break;
                case 3:
                    volume.destinationEvaluationSettings.Value.destinationEvaluationFilter=gate;
                    gate.destination=0;
                    Check(volume.destinationEvaluationFilter.GetDestinationAnchorIndex(volume)==0);
                    near.gameObject.SetActive(false);
                    Check(volume.destinationEvaluationFilter.GetDestinationAnchorIndex(volume)==-1);
                    near.gameObject.SetActive(true);
                    volume.destinationAnchorChanged-=Changed;
                    int count=signals;
                    Enter(left);CheckView(blue,true);Leave(left);
                    Check(signals==count);
                    Check(blue.removed==blue.attached&&green.removed==green.attached);
                    Add(blue.removed);Add(green.removed);Add(signals);Finish();return;
            }
            Add(signals);Add(blue.attached);Add(green.attached);Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
