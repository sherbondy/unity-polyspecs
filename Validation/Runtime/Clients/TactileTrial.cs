using System;
using UnityEngine;
using Unity.XR.CoreUtils.Bindings.Variables;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;

// Drive Unity's XRPokeFollowAffordance with a game-defined provider.
// Local coordinates are measured a frame after each sample, after its
// LateUpdate. Include non-uniform scale, a child target and a release.
public sealed class TactileTrial : HallTrial,IPokeStateDataProvider
{
    readonly BindableVariable<PokeStateData> state=new BindableVariable<PokeStateData>();
    IReadOnlyBindableVariable<PokeStateData> IPokeStateDataProvider.pokeStateData=>state;
    public XRPokeFollowAffordance motion;
    public XRPokeFilter filter;
    public XRSimpleInteractable pad;
    public XRRayInteractor pointer;
    public Transform tip,cap;
    public BoxCollider alternate;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var plate=new GameObject("Spring").transform;
        plate.SetParent(transform,false);
        plate.position=new Vector3(1,2,3);
        plate.localRotation=Quaternion.Euler(20,15,-15);
        plate.localScale=new Vector3(.5f,.75f,1.5f);
        tip=new GameObject("Contact").transform;tip.SetParent(plate,false);
        tip.localPosition=new Vector3(.014f,.008f,.001f);
        cap=new GameObject("Cap").transform;cap.SetParent(plate,false);
        motion=plate.gameObject.AddComponent<XRPokeFollowAffordance>();
        motion.pokeFollowTransform=cap;
        motion.smoothingSpeed=0;
        motion.clampToMaxDistance=true;motion.maxDistance=.025f;
        cap.localPosition=new Vector3(.002f,.004f,.01f);
        var face=new GameObject("Pad");
        face.transform.position=new Vector3(0,0,5);
        var surface=face.AddComponent<BoxCollider>();surface.isTrigger=true;
        alternate=face.AddComponent<BoxCollider>();alternate.center=Vector3.forward;
        pad=face.AddComponent<XRSimpleInteractable>();
        filter=face.AddComponent<XRPokeFilter>();
        filter.pokeInteractable=pad;filter.pokeCollider=surface;
        filter.pokeConfiguration=new PokeThresholdDatumProperty(new PokeThresholdData{
            pokeDirection=PokeAxis.Z,interactionDepthOffset=.002f,enablePokeAngleThreshold=true,pokeAngleThreshold=70});
        pointer=new GameObject("Aim").AddComponent<XRRayInteractor>();
        pointer.transform.position=Vector3.right*8;
    }
#endif
    void Read(Vector3 expected){
        Add(cap.localPosition);Add(motion.initialPosition);
        Check((cap.localPosition-expected).sqrMagnitude<.00000001f);
    }
    void Push(Transform target,float z){
        state.Value=new PokeStateData{
            target=target,axisAlignedPokeInteractionPoint=target.TransformPoint(Vector3.forward*z),
            axisNormal=target.forward,interactionStrength=Mathf.Abs(z)*12,meetsRequirements=z<0};
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0){
                Check(motion.enabled&&motion.pokeFollowTransform==cap);
                Check(ReferenceEquals(motion.GetComponentInParent<IPokeStateDataProvider>(),this));
                Check(filter.pokeInteractable==pad&&filter.pokeCollider!=alternate);
                Check(filter.pokeConfiguration.Value.pokeDirection==PokeAxis.Z);
                Check(filter.canProcess&&filter.Process(pointer,pad));
                Add(filter.Process(pointer,pad,.43f));
                Add(filter.pokeConfiguration.Value.pokeAngleThreshold);
                filter.pokeCollider=alternate;
                Check(filter.pokeCollider==alternate);
                filter.pokeConfiguration.Value.interactionDepthOffset=.004f;
                Add(filter.pokeConfiguration.Value.interactionDepthOffset);
                Check(pad.selectFilters.count==1&&pad.interactionStrengthFilters.count==1);
                Check(ReferenceEquals(pad.selectFilters.GetAt(0),filter));
                Check(filter.pokeStateData!=null);
                Push(tip,-.042f);
            }else if(phase==1){
                Read(Vector3.back*.025f);
                Push(motion.transform,.014f);
            }else if(phase==2){
                Read(Vector3.forward*.014f);
                motion.applyIfChildIsTarget=false;
                Push(tip,-.013f);
            }else if(phase==3){
                Read(motion.initialPosition);
                motion.clampToMaxDistance=false;motion.returnToInitialPosition=false;
                Push(motion.transform,-.04f);
            }else if(phase==4){
                Read(Vector3.back*.04f);
                state.Value=default;
            }else{
                Read(Vector3.back*.04f);
                motion.clampToMaxDistance=true;motion.ResetFollowTransform();
                Read(motion.initialPosition);Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
