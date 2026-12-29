using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class JunctionTrial : MonoBehaviour
{
    public XRInteractionManager first, second;
    public XRInteractionGroup group;
    public XRSocketInteractor socket;
    public XRSimpleInteractable parent, tool, child;
    public XRInteractableSnapVolume snap;

    readonly List<IXRInteractor> hands=new List<IXRInteractor>();
    readonly List<IXRInteractable> items=new List<IXRInteractable>();
    readonly List<IXRInteractionGroup> groups=new List<IXRInteractionGroup>();
    readonly List<XRInteractableSnapVolume> volumes=new List<XRInteractableSnapVolume>();
    readonly List<IXRInteractable> parents=new List<IXRInteractable>();
    readonly List<IXRInteractable> inherited=new List<IXRInteractable>();
    int entered, exited, trace, callbacks, canceled, destroyed;
    bool transfer;
    public int count, stage, checks;
    public int[] sections = new int[15];
    public float[] samples = new float[960];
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

    void Mark(int code, XRInteractionManager manager)
    {
        Check(manager==first||manager==second,"callback manager");
        trace=(trace*29+code+(manager==second?13:0))%65521;
        callbacks++;
    }

    void Subscribe(XRInteractionManager manager)
    {
        manager.interactorRegistered+=e=>{
            Check(e.interactorObject==socket,"registered socket");
            Mark(e.containingGroupObject==null?1:2,e.manager);
            entered++;
        };
        manager.interactorUnregistered+=e=>{
            Check(e.interactorObject==socket,"unregistered socket");
            Mark(3,e.manager);exited++;
            if(e.managerDestroyed)destroyed++;
        };
        manager.interactableRegistered+=e=>{
            Mark(e.interactableObject==tool?4:5,e.manager);
            entered++;
        };
        manager.interactableUnregistered+=e=>{
            Mark(6,e.manager);exited++;
            if(e.managerDestroyed)destroyed++;
        };
        manager.interactionGroupRegistered+=e=>{
            Check(e.interactionGroupObject==group,"registered group");
            Mark(7,e.manager);entered++;
        };
        manager.interactionGroupUnregistered+=e=>{
            Mark(8,e.manager);exited++;
        };
        manager.snapVolumeRegistered+=e=>{
            Check(e.snapVolume==snap,"registered snap");
            Mark(9,e.manager);entered++;
        };
        manager.snapVolumeUnregistered+=e=>{
            Check(e.snapVolume==snap,"unregistered snap");
            Mark(10,e.manager);exited++;
        };
    }

    void Start()
    {
        Subscribe(first);
        Subscribe(second);
        socket.registered+=e=>Mark(11,e.manager);
        socket.unregistered+=e=>Mark(12,e.manager);
        socket.selectExited.AddListener(e=>{if(e.isCanceled)canceled++;});
        tool.registered+=e=>{
            Mark(14,e.manager);
            if(!transfer)return;
            transfer=false;
            tool.interactionManager=second;
        };
        tool.unregistered+=e=>Mark(15,e.manager);
        group.registered+=e=>Mark(16,e.manager);
        group.unregistered+=e=>Mark(17,e.manager);
        snap.registered+=e=>Mark(18,e.manager);
        snap.unregistered+=e=>Mark(19,e.manager);
        Check(first.logInteractionPreventedWarnings,"manager defaults");
        first.logInteractionPreventedWarnings=false;
        Check(!first.logInteractionPreventedWarnings,"logging change");
    }

    void Read(XRInteractionManager m)
    {
        m.GetRegisteredInteractors(hands);
        m.GetRegisteredInteractables(items);
        m.GetRegisteredInteractionGroups(groups);
        m.GetRegisteredSnapVolumes(volumes);
        Note(hands.Count);Note(items.Count);Note(groups.Count);Note(volumes.Count);
        Note(m.IsRegistered((IXRInteractor)socket));Note(m.IsRegistered((IXRInteractable)tool));
        Note(m.IsRegistered((IXRInteractionGroup)group));Note(m.IsRegistered(snap));
        Check(hands.Contains(socket)==m.IsRegistered((IXRInteractor)socket),"hand list");
        Check(items.Contains(tool)==m.IsRegistered((IXRInteractable)tool),"target list");
        Check(groups.Contains(group)==m.IsRegistered((IXRInteractionGroup)group),"group list");
        Check(volumes.Contains(snap)==m.IsRegistered(snap),"volume list");
        var c=tool.colliders[0];
        Note(m.IsColliderRegisteredToInteractable(c));
        Note(m.TryGetInteractableForCollider(c,out var direct)&&direct==tool);
        var sensor=snap.snapCollider;
        Note(m.IsColliderRegisteredSnapVolume(sensor));
        Note(m.TryGetInteractableForCollider(sensor,out var attached,out var volume)&&attached==tool&&volume==snap);
        Note(m.IsHandSelecting(InteractorHandedness.Left));
        Note(m.IsHandSelecting(InteractorHandedness.Right));
        m.GetParentRelationships(tool,parents,inherited);
        Note(parents.Count);Note(inherited.Count);
        m.GetParentRelationships((IXRInteractor)socket,parents);
        Note(parents.Count);
        m.GetParentRelationships(child,parents);
        Note(parents.Contains(parent));
        m.GetInteractionGroups(groups);
        Note(groups.Count);Note(m.GetInteractionGroup(group.groupName)==group);
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        switch(stage)
        {
            case 0:
                Check(child.parentInteractable==parent&&!child.autoFindParentInteractableInHierarchy,"parent discovery");
                Check(socket.containingGroup==group&&first.GetInteractionGroup(group.groupName)==group,"authored membership");
                Check(first.IsRegistered((IXRInteractor)socket)&&first.IsRegistered((IXRInteractable)tool),"initial membership");
                Check(first.IsColliderRegisteredSnapVolume(snap.snapCollider),"volume lookup");
                break;
            case 1:
                string initial=InteractionLayerMask.LayerToName(0);
                Check(initial=="Default"&&InteractionLayerMask.NameToLayer(initial)==0,"default interaction layer");
                Check(InteractionLayerMask.LayerToName(32)==string.Empty&&InteractionLayerMask.NameToLayer("Missing layer")==-1,"invalid layer");
                InteractionLayerMask mask=InteractionLayerMask.GetMask(initial,"Missing layer");
                Check(mask.value==1,"named mask");
                mask.value|=1<<31;
                tool.interactionLayers=mask;
                socket.interactionLayers=1<<31;
                Check(((IXRInteractor)socket).interactionLayers.value==int.MinValue,"highest bit");
                Note(((IXRInteractable)tool).interactionLayers.value>>31);
                Note(first.IsSelectPossible(socket,tool));
                socket.handedness=InteractorHandedness.Right;
                Check(((IXRInteractor)socket).handedness==InteractorHandedness.Right,"hand changed");
                socket.interactionLayers=tool.interactionLayers=1;
                break;
            case 2:
                Check(first.RegisterParentRelationship((IXRInteractor)socket,parent),"explicit parent");
                Check(!first.RegisterParentRelationship((IXRInteractor)socket,parent),"repeated parent");
                Check(first.RegisterParentRelationship((IXRInteractable)tool,child),"second branch");
                break;
            case 3:
                first.SelectEnterUnconditionally(socket,tool);
                Check(socket.hasSelection&&tool.isSelected,"manual selection");
                first.GetParentRelationships(tool,parents,inherited);
                Check(parents.Contains(child)&&inherited.Contains(parent),"inherited parent");
                Note(first.IsHandSelecting(InteractorHandedness.Right));
                Note(first.IsHandSelecting(InteractorHandedness.Left));
                Check(first.UnregisterParentRelationship((IXRInteractor)socket,parent),"remove during selection");
                first.GetParentRelationships(tool,parents,inherited);
                Check(parents.Count==1&&inherited.Count==0,"explicit parent survives");
                first.UnregisterInteractor((IXRInteractor)socket);
                Check(!tool.isSelected&&!socket.hasSelection&&canceled==1,"canceled before unregister");
                break;
            case 4:
                XRInteractionManager.RegisterWithWaitlist((IXRInteractor)socket);
                XRInteractionManager.UnregisterFromWaitList((IXRInteractor)socket);
                first.RegisterWaitlistItems();
                Check(!first.IsRegistered((IXRInteractor)socket),"removed from waitlist");
                XRInteractionManager.RegisterWithWaitlist((IXRInteractor)socket);
                first.RegisterWaitlistItems();
                first.RegisterInteractor((IXRInteractor)socket);
                Check(first.IsRegistered((IXRInteractor)socket),"one registration");
                break;
            case 5:
                snap.enabled=false;
                Check(!first.IsColliderRegisteredSnapVolume(snap.snapCollider),"disabled volume");
                Check(first.IsColliderRegisteredToInteractable(tool.colliders[0]),"direct collider survives");
                break;
            case 6:
                snap.enabled=true;
                Check(first.TryGetInteractableForCollider(snap.snapCollider,out var target,out var found)&&found==snap&&target==tool,"volume restored");
                break;
            case 7:
                tool.interactionManager=second;
                Check(!first.IsRegistered((IXRInteractable)tool)&&second.IsRegistered((IXRInteractable)tool),"independent managers");
                break;
            case 8:
                tool.interactionManager=first;
                group.enabled=false;
                Check(socket.containingGroup==null&&first.IsRegistered((IXRInteractor)socket),"standalone member");
                break;
            case 9:
                group.enabled=true;
                Check(socket.containingGroup==group,"rejoined group");
                break;
            case 10:
                transfer=true;
                tool.enabled=false;
                tool.enabled=true;
                Check(!transfer&&tool.interactionManager==second&&!first.IsRegistered((IXRInteractable)tool)&&
                    second.IsRegistered((IXRInteractable)tool),"transfer from callback");
                break;
            case 11:
                tool.interactionManager=first;
                Check(first.UnregisterParentRelationship((IXRInteractable)tool,child),"remove explicit parent");
                first.GetValidTargets(socket,items);
                Check(items.Count==0,"unoccupied socket");
                break;
            case 12:
                first.enabled=false;
                Check(first.IsRegistered((IXRInteractor)socket)&&first.IsRegistered((IXRInteractable)tool),"paused manager keeps registration");
                break;
            case 13:
                first.enabled=true;
                socket.enabled=false;
                Check(!first.IsRegistered((IXRInteractor)socket),"paused member unregisters");
                break;
            case 14:
                socket.enabled=true;
                Check(first.IsRegistered((IXRInteractor)socket)&&entered==exited,"balanced lifetime");
                complete=true;
                break;
        }
        Read(first);Read(second);
        Note(trace);Note(callbacks);Note(entered);Note(exited);Note(canceled);Note(destroyed);
        End();
    }
}
