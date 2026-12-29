using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class BerthTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRInteractionGroup group,nest;
    public XRSocketInteractor left,right;
    public XRSimpleInteractable crate;
    public XRInteractableSnapVolume snap;
    public Collider main,lid,oldSensor,newSensor;

    readonly List<IXRGroupMember> members=new List<IXRGroupMember>();
    readonly HashSet<IXRGroupMember> overrides=new HashSet<IXRGroupMember>();
    readonly List<IXRTargetPriorityInteractor> picks=new List<IXRTargetPriorityInteractor>();
    readonly List<IXRSelectInteractable> targets=new List<IXRSelectInteractable>();
    int edited, digest, added, removed, shifted, ordinary, swapped, closed;
    SelectEnterEvent original;
    public int count, stage, checks;
    public int[] sections = new int[20];
    public float[] samples = new float[1350];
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
        crate.collidersChanged+=args=>{
            edited++;
            digest=digest*11+(int)args.updateType*3+(args.collider==lid?1:args.collider==main?2:0);
            Check(args.interactable==crate,"collider owner");
        };
        room.interactorRegistered+=args=>{added++;if(args.containingGroupObject==nest)shifted++;};
        room.interactorUnregistered+=args=>removed++;
        original=left.selectEntered;
        original.AddListener(e=>{Check(e.interactorObject==left,"own event");ordinary++;});
        right.selectEntered.AddListener(e=>{Check(e.interactorObject==left||e.interactorObject==right,"changed event");swapped++;});
        crate.selectExited.AddListener(e=>closed++);
    }

    void Record()
    {
        group.GetGroupMembers(members);
        Note(members.Count);
        foreach(var m in members)Note(m==left?1:m==right?2:3);
        Note(left.containingGroup==group);Note(right.containingGroup==nest);
        Note(group.activeInteractor==left);
        Note(group.HasDependencyOnGroup(nest));
        Note(group.GroupMemberIsPartOfOverrideChain(right,left));
        Note(group.startingGroupMembers.Count);
        Note(added);Note(removed);Note(shifted);
        Note(crate.colliders.Count);Note(edited);Note(digest);
        Note(room.IsColliderRegisteredToInteractable(main));Note(room.IsColliderRegisteredToInteractable(lid));
        Note(room.IsColliderRegisteredSnapVolume(oldSensor));Note(room.IsColliderRegisteredSnapVolume(newSensor));
        Note((int)crate.selectMode);
        Note(ordinary);Note(swapped);Note(closed);
        Note(left.hasSelection);Note(left.isPerformingManualInteraction);Note(left.hasHover);
        Note(left.GetInteractionStrength(crate));Note(crate.GetInteractionStrength(left));
        Note(left.largestInteractionStrength.Value);Note(crate.largestInteractionStrength.Value);
        Note((int)left.targetPriorityMode);
        picks.Clear();
        bool hit=room.IsHighestPriorityTarget(crate,picks);
        Note(hit);Note(picks.Count);Note(targets.Count);
        Check(hit==(picks.Count>0)&&hit==picks.Contains(left),"priority list");
        Check(!left.hasSelection||crate.IsSelected(left),"paired selection");
        Check(crate.GetCustomReticle(left)==null,"no reticle");
        Check(left.selectedInteractableMovementTypeOverride==XRBaseInteractable.MovementType.Instantaneous,"socket motion");
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        switch(stage)
        {
            case 0:
                Check(group.ContainsGroupMember(left)&&group.ContainsGroupMember(right),"initial members");
                group.GetInteractionOverridesForGroupMember(right,overrides);
                Check(overrides.Count==1&&overrides.Contains(left),"starting override");
                Check(group.RemoveStartingInteractionOverride(right,left),"edit starting override");
                Check(group.GroupMemberIsPartOfOverrideChain(right,left),"preserve live order");
                Check(group.RemoveInteractionOverrideForGroupMember(right,left),"remove live override");
                group.AddInteractionOverrideForGroupMember(left,right);
                Check(group.GroupMemberIsPartOfOverrideChain(left,right),"new direction");
                Check(group.ClearInteractionOverridesForGroupMember(left),"clear override");
                break;
            case 1:
                group.MoveGroupMemberTo(right,0);
                ((IXRInteractionGroup)group).GetGroupMembers(members);
                Check(members.Count==2&&members[0]==right,"move to front");
                Check(group.RemoveGroupMember(right)&&!group.RemoveGroupMember(right),"remove once");
                Check(right.containingGroup==null,"remove group");
                break;
            case 2:
                nest.AddGroupMember(right);
                group.AddGroupMember(nest);
                Check(group.HasDependencyOnGroup(nest)&&!nest.HasDependencyOnGroup(group),"nested order");
                Check(nest.containingGroup==group&&right.containingGroup==nest,"nested ownership");
                group.AddInteractionOverrideForGroupMember(left,nest);
                Check(group.GroupMemberIsPartOfOverrideChain(left,nest),"nested override");
                break;
            case 3:
                group.ClearGroupMembers();
                Check(left.containingGroup==null&&nest.containingGroup==null,"flatten");
                Check(nest.RemoveGroupMember(right),"remove nested member");
                group.AddGroupMember(left);
                group.AddGroupMember(right);
                Check(left.containingGroup==group&&right.containingGroup==group,"rebuild");
                break;
            case 4:
                Check(!crate.RegisterCollider(main)&&!crate.UnregisterCollider(lid),"unchanged list");
                Check(crate.RegisterCollider(lid)&&room.IsColliderRegisteredToInteractable(lid),"link child");
                Check(room.TryGetInteractableForCollider(lid,out var linked)&&linked==crate,"child map");
                break;
            case 5:
                Check(crate.UnregisterCollider(main)&&!room.IsColliderRegisteredToInteractable(main),"unlink primary");
                crate.RefreshColliders();
                Check(crate.colliders.Count==2&&edited==3,"refresh list");
                crate.RefreshColliders();
                Check(edited==3&&room.IsColliderRegisteredToInteractable(main),"unchanged refresh");
                break;
            case 6:
                lid.enabled=false;
                Check(crate.UnregisterCollider(lid),"drop disabled");
                lid.enabled=true;
                Check(crate.RegisterCollider(lid)&&edited==5,"restore disabled");
                break;
            case 7:
                snap.snapCollider=newSensor;
                Check(!room.IsColliderRegisteredSnapVolume(oldSensor)&&room.IsColliderRegisteredSnapVolume(newSensor),"alternate snap");
                Check(room.TryGetInteractableForCollider(newSensor,out var item,out var volume)&&volume==snap&&item==crate,"volume lookup");
                break;
            case 8:
                snap.snapCollider=oldSensor;
                Check(!room.IsColliderRegisteredSnapVolume(newSensor)&&room.IsColliderRegisteredSnapVolume(oldSensor),"restore snap");
                crate.selectMode=InteractableSelectMode.Multiple;
                Check(crate.selectMode==InteractableSelectMode.Multiple,"multiple selection");
                break;
            case 9:
                left.StartManualInteraction((IXRSelectInteractable)crate);
                Check(left.isPerformingManualInteraction&&ordinary==1&&crate.IsSelected(left),"manual grab");
                left.EndManualInteraction();
                Check(!left.hasSelection&&!left.isPerformingManualInteraction&&closed==1,"manual release");
                break;
            case 10:
                crate.selectMode=InteractableSelectMode.Single;
                left.selectEntered=right.selectEntered;
                Check(ReferenceEquals(left.selectEntered,right.selectEntered),"event identity");
                left.StartManualInteraction((IXRSelectInteractable)crate);
                left.EndManualInteraction();
                left.selectEntered=original;
                Check(ordinary==1&&swapped==1&&closed==2,"redirected listener");
                break;
            case 11:
                left.targetsForSelection=targets;
                left.targetPriorityMode=TargetPriorityMode.All;
                Check(ReferenceEquals(left.targetsForSelection,targets),"selection candidates");
                crate.transform.position=left.transform.position;
                Physics.SyncTransforms();
                break;
            case 12:
            case 13:
                break;
            case 14:
                Check(room.IsHighestPriorityTarget(crate)&&left.hasSelection,"automatic selection");
                Check(targets.Count==1&&targets[0]==crate,"one valid target");
                Check(left.GetInteractionStrength(crate)==1&&left.largestInteractionStrength.Value==1,"strength");
                left.targetPriorityMode=TargetPriorityMode.HighestPriorityOnly;
                break;
            case 15:
                Check(room.IsHighestPriorityTarget(crate)&&targets.Count==1,"top priority");
                left.targetPriorityMode=TargetPriorityMode.None;
                break;
            case 16:
                Check(!room.IsHighestPriorityTarget(crate)&&targets.Count==0,"priority cleared");
                left.socketActive=false;
                break;
            case 17:
                Check(!left.hasSelection&&left.largestInteractionStrength.Value==0,"strength reset");
                crate.transform.position=Vector3.right*10;
                Physics.SyncTransforms();
                break;
            case 18:
                left.socketActive=true;
                break;
            case 19:
                Check(!left.hasSelection&&!left.hasHover,"empty socket");
                Check(added==removed&&shifted>0,"group lifecycle");
                Check(ordinary==2&&swapped==1&&closed==3,"event lifetime");
                complete=true;
                break;
        }
        Record();
        End();
    }
}
