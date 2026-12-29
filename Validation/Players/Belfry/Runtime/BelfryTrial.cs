using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

using UnityEngine.XR.Interaction.Toolkit.Transformers;
using Mode=UnityEngine.XR.Interaction.Toolkit.Interactables.XRBaseInteractable.MovementType;
using Phase=UnityEngine.XR.Interaction.Toolkit.XRInteractionUpdateOrder.UpdatePhase;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class BelfryTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRGrabInteractable item;
    public XRDirectInteractor left,right;
    public Rigidbody body;
    public Transform stand,art,fixedGrip;

    int entered,first,last,exited,canceled;
    Transform firstAnchor,secondAnchor;
    Vector3 position;
    readonly Dock dock=new Dock();

    // A project-authored transformer receives the same registration,
    // pose mutation, hand-off and release messages as a built-in one.
    sealed class Dock : IXRDropTransformer
    {
        public int links,unlinks,grabs,changes,drops,finishes;
        public IXRSelectInteractor hand;
        public bool canProcess=>true;
        public bool canProcessOnDrop=>drops>finishes;
        public void OnLink(XRGrabInteractable x) => links++;
        public void OnUnlink(XRGrabInteractable x) => unlinks++;
        public void OnGrab(XRGrabInteractable x) => grabs++;
        public void OnGrabCountChanged(XRGrabInteractable x,Pose p,Vector3 s) => changes++;
        public void OnDrop(XRGrabInteractable x,DropEventArgs e)
        {
            drops++;
            hand=e.selectExitEventArgs.interactorObject;
        }
        public void Process(XRGrabInteractable x,Phase phase,ref Pose pose,ref Vector3 scale)
        {
            if(x.isSelected)return;
            finishes++;
            pose.position.y=.125f;
        }
    }
    public int count, stage, checks;
    public int[] sections = new int[22];
    public float[] samples = new float[2400];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;


    void Start()
    {
        item.firstSelectEntered.AddListener(e=>first++);
        item.lastSelectExited.AddListener(e=>last++);
        item.selectEntered.AddListener(e=>{
            entered++;
            Check(item.IsSelected(e.interactorObject)&&e.manager==room,"entry owner");
        });
        item.selectExited.AddListener(e=>{
            exited++;
            if(e.isCanceled)canceled++;
            Check(!item.IsSelected(e.interactorObject)&&e.interactableObject==item,"exit owner");
        });
    }

    void Record()
    {
        var t=item.transform;
        var pose=item.GetTargetPose();
        Note(t.position);Note(t.rotation);Note(t.localScale);
        Note(pose.position);Note(pose.rotation);Note(item.GetTargetLocalScale());
        Note(art.position);Note(art.rotation);Note(art.localScale);
        Note(body.linearVelocity);Note(body.angularVelocity);
        Note(body.isKinematic);Note(body.useGravity);Note(t.parent==stand);
        Note((int)item.movementType);Note(item.isSelected);Note(item.interactorsSelecting.Count);
        Note(item.firstInteractorSelecting==left);Note(item.firstInteractorSelecting==right);
        Note(item.singleGrabTransformersCount);Note(item.multipleGrabTransformersCount);
        Note(entered);Note(first);Note(last);Note(exited);Note(canceled);
        Note(dock.links);Note(dock.unlinks);Note(dock.grabs);Note(dock.changes);
        Note(dock.drops);Note(dock.finishes);
        Check(item.interactorsSelecting.Count==entered-exited,"balanced roster");
        Check(item.isSelected==(first!=last),"first and last");
        Check(left.hasSelection==item.IsSelected(left)&&right.hasSelection==item.IsSelected(right),"bidirectional selection");
        Check(item.predictedVisualsTransform==art,"predicted child");
        Check(!item.isSelected||!body.useGravity,"held gravity");
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        var t=item.transform;
        switch(stage)
        {
            case 0:
                Check(t.parent==stand&&art.parent==t,"authored parents");
                Check(item.useDynamicAttach&&item.reinitializeDynamicAttachEverySingleGrab,"authored flags");
                Check(item.unparentTransformOnGrab&&item.retainTransformParent,"parent policy");
                Check(item.GetAttachTransform(left)==t,"initial attach");
                break;
            case 1:
                left.StartManualInteraction((IXRSelectInteractable)item);
                Check(t.parent==null&&body.isKinematic&&left.isPerformingManualInteraction,"detach from stand");
                firstAnchor=item.GetAttachTransform(left);
                Check(firstAnchor!=t&&firstAnchor.parent==t,"first point");
                Note(item.GetAttachPoseOnSelect(left).position);
                Note(item.GetLocalAttachPoseOnSelect(left).position);
                break;
            case 2:
                var general=item.GetComponent<XRGeneralGrabTransformer>();
                Check(general!=null&&item.GetSingleGrabTransformerAt(0)==general,"default transformer");
                general.allowTwoHandedScaling=true;
                general.thresholdMoveRatioForScale=0;
                general.clampScaling=false;
                general.scaleMultiplier=1;
                item.AddMultipleGrabTransformer(general);
                left.transform.position+=Vector3.up*.03f;
                right.transform.position+=Vector3.up*.03f;
                break;
            case 3:
                right.StartManualInteraction((IXRSelectInteractable)item);
                secondAnchor=item.GetAttachTransform(right);
                Check(secondAnchor!=firstAnchor&&secondAnchor.parent==t,"distinct points");
                Check(item.firstInteractorSelecting==left&&item.interactorsSelecting.Count==2,"two hands");
                Note(item.GetAttachPoseOnSelect(right).position);
                Note(item.GetLocalAttachPoseOnSelect(right).position);
                break;
            case 4:
                left.transform.position-=Vector3.right*.025f;
                right.transform.position+=Vector3.right*.025f;
                break;
            case 5:
                Check(t.localScale.x>1.1f,"two-hand scale");
                left.transform.position-=Vector3.up*.04f;
                right.transform.position+=Vector3.up*.04f;
                break;
            case 6:
                Check(Quaternion.Angle(Quaternion.identity,t.rotation)>2,"two-hand turn");
                position=t.position;
                left.EndManualInteraction();
                Check(item.firstInteractorSelecting==left&&item.IsSelected(right),"first hand memory");
                break;
            case 7:
                Check(Vector3.Distance(t.position,position)<.001f,"continuous hand-off");
                Check(item.GetAttachTransform(right)==secondAnchor,"retained point");
                item.throwOnDetach=false;
                right.EndManualInteraction();
                Check(!item.isSelected&&t.parent==stand&&!body.isKinematic,"stand restored");
                break;
            case 8:
                item.SetTargetPose(new Pose(new Vector3(1.5f,.2f,0f),Quaternion.identity));
                item.SetTargetLocalScale(Vector3.one);
                Check(item.GetTargetLocalScale()==Vector3.one&&item.GetTargetPose().position.y==.2f,"new targets");
                item.ProcessInteractable(Phase.Dynamic);
                Check(t.position==item.GetTargetPose().position&&t.localScale==Vector3.one,"apply targets");
                left.transform.position=t.position;
                right.transform.position=t.position+Vector3.right*.1f;
                item.useDynamicAttach=false;
                item.secondaryAttachTransform=fixedGrip;
                break;
            case 9:
                left.StartManualInteraction((IXRSelectInteractable)item);
                right.StartManualInteraction((IXRSelectInteractable)item);
                Check(item.GetAttachTransform(left)==t&&item.GetAttachTransform(right)==fixedGrip,"authored grips");
                right.EndManualInteraction();
                left.EndManualInteraction();
                item.secondaryAttachTransform=null;
                item.useDynamicAttach=true;
                break;
            case 10:
                item.movementType=Mode.Kinematic;
                left.StartManualInteraction((IXRSelectInteractable)item);
                position=t.position;
                left.transform.position+=Vector3.up*.015f;
                item.ProcessInteractable(Phase.Dynamic);
                Check(body.isKinematic&&t.position==position,"physics pending");
                Check(art.position.y>position.y+.11f,"predicted visual");
                Note(art.position);
                item.ProcessInteractable(Phase.OnBeforeRender);
                Note(item.GetAttachTransform(left).position);
                item.ProcessInteractable(Phase.Fixed);
                break;
            case 11:
                Check(t.position.y>position.y+.01f,"kinematic motion");
                item.movementType=Mode.VelocityTracking;
                Check(!body.isKinematic,"switch to velocity");
                item.limitLinearVelocity=true;
                item.maxLinearVelocityDelta=.3f;
                item.velocityDamping=1;
                item.velocityScale=1;
                left.transform.position+=Vector3.up*.1f;
                item.ProcessInteractable(Phase.Dynamic);
                item.ProcessInteractable(Phase.Fixed);
                Check(Mathf.Abs(body.linearVelocity.magnitude-.3f)<.001f,"velocity clamp");
                Note(body.linearVelocity);
                item.movementType=Mode.Instantaneous;
                Check(body.isKinematic&&art.localPosition==Vector3.up*.1f,"visual reset");
                left.EndManualInteraction();
                body.linearVelocity=Vector3.zero;
                item.limitLinearVelocity=false;
                break;
            case 12:
                item.AddSingleGrabTransformer(dock);
                item.ProcessInteractable(Phase.Dynamic);
                Check(dock.links==1&&item.singleGrabTransformersCount==2,"link drop transformer");
                left.StartManualInteraction((IXRSelectInteractable)item);
                break;
            case 13:
                Check(dock.grabs==1&&dock.changes==1,"grab callback");
                left.EndManualInteraction();
                Check(dock.drops==1&&dock.hand==left,"drop owner");
                item.ProcessInteractable(Phase.Dynamic);
                Check(dock.finishes==1&&Mathf.Abs(t.position.y-.125f)<.0001f,"drop pose");
                Check(item.RemoveSingleGrabTransformer(dock)&&dock.unlinks==1,"unlink");
                break;
            case 14:
                left.transform.position=t.position;
                item.throwOnDetach=true;
                item.throwVelocityScale=1.5f;
                item.throwAngularVelocityScale=.75f;
                left.StartManualInteraction((IXRSelectInteractable)item);
                break;
            case 15:
            case 16:
            case 17:
                left.transform.position+=Vector3.right*.03f;
                left.transform.rotation=Quaternion.Euler(0,0,(stage-14)*4);
                break;
            case 18:
                left.EndManualInteraction();
                Check(!body.isKinematic&&body.linearVelocity.sqrMagnitude==0,"late release pending");
                item.ProcessInteractable(Phase.Late);
                Check(body.linearVelocity.x>.2f&&body.angularVelocity.z>.1f,"throw momentum");
                Note(body.linearVelocity);Note(body.angularVelocity);
                body.linearVelocity=body.angularVelocity=Vector3.zero;
                break;
            case 19:
                item.unparentTransformOnGrab=false;
                item.throwOnDetach=false;
                left.StartManualInteraction((IXRSelectInteractable)item);
                Check(t.parent==stand,"keep parent");
                room.SelectCancel((IXRSelectInteractor)left,item);
                Check(canceled==1&&t.parent==stand,"cancel selection");
                break;
            case 20:
                item.unparentTransformOnGrab=true;
                item.retainTransformParent=false;
                right.StartManualInteraction((IXRSelectInteractable)item);
                right.EndManualInteraction();
                Check(t.parent==null,"leave detached");
                break;
            case 21:
                Check(!item.isSelected&&entered==exited&&last==first,"all released");
                Check(first==7&&entered==9,"handoff counts");
                Check(!body.isKinematic&&art.localPosition==Vector3.up*.1f,"final physics");
                complete=true;
                break;
        }
        Record();
        End();
    }
}
