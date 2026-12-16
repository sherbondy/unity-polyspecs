using RootMotion.FinalIK;
using UnityEngine;

// Drive distance, visibility and target changes through the installed
// level-of-detail controller and rig. Sample after the renderer has had
// time to publish a culling result, independent of first-frame timing.
[DefaultExecutionOrder(7000)]
public sealed class DetailTrial : PackageTrial
{
    public VRIK rig;
    public VRIKLODController levels;
    public Camera viewer;
    Vector3 initial,hand;
    RenderTexture frame;
    int tick;
    void Start(){
        frame=new RenderTexture(160,120,24,RenderTextureFormat.ARGB32);
        initial=rig.transform.position;
        hand=rig.solver.rightArm.target.position;
        viewer.transform.rotation=Quaternion.identity;
        Check(viewer==Camera.main&&levels.LODRenderer!=null,"viewer");
    }
    void OnDestroy(){if(frame){frame.Release();Destroy(frame);}}
    void LateUpdate(){
        if(complete)return;
        try{
            int segment=tick/8,step=tick%8;
            int goal=segment==0||segment==5?0:segment==1||segment==4?1:2;
            if(step==0){
                viewer.transform.position=initial+new Vector3(0,1,goal==1?-8:-3);
                levels.LODDistance=5;
                levels.allowCulled=true;
                levels.LODRenderer.enabled=goal!=2;
            }
            // Batch Mode has no Game view. Run one real camera cull
            // and render on each side of the comparison.
            viewer.targetTexture=frame;
            viewer.Render();
            viewer.targetTexture=null;
            var target=rig.solver.rightArm.target;
            target.position=hand+new Vector3(.04f*Mathf.Sin(.2f*tick),.01f*tick/8,.04f*Mathf.Cos(.2f*tick));
            if(step>=5){
                int lod=rig.solver.LOD;
                Check(lod==goal,"expected LOD "+goal+" got "+lod+" segment "+segment);
                Check(levels.LODRenderer.isVisible==(goal!=2),"renderer");
                Record(segment);Record(lod);Record(levels.LODRenderer.isVisible?1:0);
                Record(Vector3.Distance(initial,viewer.transform.position));
                Position(target.position);
                Position(rig.references.head.position);
                Position(rig.references.rightHand.position);
                Position(rig.references.leftHand.position);
                Position(rig.references.rightHand.forward);
            }
            if(++tick==48)Finish();
        }catch(System.Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
