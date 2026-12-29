using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Transformers;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Utilities;

// This same game script runs in the Unity player and the standalone Lens.
// External observers read only the serialized reference fields below.
public sealed class SelectionTrial : MonoBehaviour
{
    public XRInteractionManager manager;
    public XRSocketInteractor socket;
    public XRSimpleInteractable first,second;
    public XRGrabInteractable prop;
    public XRTargetFilter ranking;
    public Transform anchor;
    public Collider surface;
    public bool complete;
    [NonSerialized] public string failure;
    public float[] samples=new float[2048];
    public int checks,count,phase;
    int entered,exited,canceled;
    void Expect(bool value){
        if(!value)throw new Exception("selection check "+checks);
        checks++;
    }
    void Record(float value){samples[count++]=value;}
    void Point(Vector3 value){Record(value.x);Record(value.y);Record(value.z);}
    void PoseSample(Pose pose){
        Point(pose.position);
        Point(pose.rotation*Vector3.forward);
        Point(pose.rotation*Vector3.up);
    }
    void Snapshots(IXRSelectInteractable x,IXRSelectInteractor p){
        PoseSample(p.GetAttachPoseOnSelect(x));
        PoseSample(p.GetLocalAttachPoseOnSelect(x));
        PoseSample(x.GetAttachPoseOnSelect(p));
        PoseSample(x.GetLocalAttachPoseOnSelect(p));
    }
    void OnEnter(SelectEnterEventArgs args){
        entered++;Record(100+entered);
        Snapshots(args.interactableObject,args.interactorObject);
    }
    void OnExit(SelectExitEventArgs args){
        exited++;Record(200+exited);
        if(args.isCanceled)canceled++;
        Record(args.isCanceled?1:0);
        Snapshots(args.interactableObject,args.interactorObject);
    }
    void OnEnable(){socket.selectEntered.AddListener(OnEnter);socket.selectExited.AddListener(OnExit);}
    void OnDisable(){socket.selectEntered.RemoveListener(OnEnter);socket.selectExited.RemoveListener(OnExit);}

    DistanceInfo CustomDistance(IXRInteractable item,Vector3 position){
        return new DistanceInfo{distanceSqr=ReferenceEquals(item,first)?81:64,point=position+Vector3.up,collider=surface};
    }
    void Result(DistanceInfo value){
        Point(value.point);
        Record(value.distanceSqr==float.MaxValue?-1:value.distanceSqr);
        Record(value.collider==surface?1:value.collider==null?0:2);
    }
    void Registration(){
        var interactors=new List<IXRInteractor>();
        var interactables=new List<IXRInteractable>();
        var groups=new List<IXRInteractionGroup>();
        var volumes=new List<XRInteractableSnapVolume>();
        manager.GetRegisteredInteractionGroups(groups);
        manager.GetRegisteredInteractors(interactors);
        manager.GetRegisteredInteractables(interactables);
        manager.GetRegisteredSnapVolumes(volumes);
        Expect(interactors.Count==2&&interactors.Contains(socket)&&interactors.Contains(support));
        Expect(interactables.Count==3&&interactables.Contains(first)&&interactables.Contains(second)&&interactables.Contains(prop));
        Expect(groups.Count==0&&volumes.Count==0);
        Record(interactors.Count);Record(interactables.Count);
        Expect(manager.IsRegistered((IXRInteractor)socket)&&manager.IsRegistered((IXRInteractable)prop));
        Expect(socket.interactionManager==manager&&first.interactionManager==manager);
        Expect(manager.TryGetInteractableForCollider(surface,out var item,out var snap)&&ReferenceEquals(item,first)&&snap==null);
        Expect(manager.TryGetInteractableForCollider(surface,out item)&&ReferenceEquals(item,first));
        first.enabled=false;
        Record(manager.IsRegistered((IXRInteractable)first)?1:0);
        Record(manager.TryGetInteractableForCollider(surface,out item)?1:0);
        Record(ReferenceEquals(item,first)?1:0);
        manager.GetRegisteredInteractables(interactables);Record(interactables.Count);
        first.enabled=true;
        Record(manager.IsRegistered((IXRInteractable)first)?1:0);
        Record(manager.TryGetInteractableForCollider(surface,out item)?1:0);
        manager.GetRegisteredInteractables(interactables);Record(interactables.Count);
        socket.disableVisualsWhenBlockedInGroup=false;
        Expect(!socket.disableVisualsWhenBlockedInGroup);
        socket.disableVisualsWhenBlockedInGroup=true;
        Expect(socket.disableVisualsWhenBlockedInGroup);
    }
    public XRSocketInteractor support;
    public XRSingleGrabFreeTransformer one;
    public XRDualGrabFreeTransformer pair;
    public XRGeneralGrabTransformer general;
    void Variant(Pose pose,Vector3 size){
        var p=pose.position;
        Expect(p.sqrMagnitude<100&&size.sqrMagnitude<100);
        PoseSample(pose);Point(size);
    }
    // Hold each list from before entry through the last exit. Keep these
    // values at the end of the transcript, after the pose and filter checks.
    List<IXRSelectInteractable> primary,helper;
    List<IXRSelectInteractor> owners;
    int index;
    readonly float[] counts=new float[30];

    void SelectionLists(bool a,bool b)
    {
        Expect(ReferenceEquals(primary,socket.interactablesSelected)&&
            ReferenceEquals(helper,support.interactablesSelected)&&ReferenceEquals(owners,prop.interactorsSelecting));
        int left=a?1:0,right=b?1:0;
        Expect(primary.Count==left&&helper.Count==right&&owners.Count==left+right);
        Expect((!a||ReferenceEquals(primary[0],prop)&&ReferenceEquals(owners[0],socket))&&
            (!b||ReferenceEquals(helper[0],prop)&&ReferenceEquals(owners[left],support)));
        counts[index++]=primary.Count;counts[index++]=helper.Count;counts[index++]=owners.Count;
    }

    List<IXRHoverInteractable> hits;
    List<IXRHoverInteractor> near,far;
    void HoverLists(bool a,bool b)
    {
        Expect(ReferenceEquals(hits,socket.interactablesHovered)&&ReferenceEquals(near,first.interactorsHovering)&&
            ReferenceEquals(far,second.interactorsHovering));
        int left=a?1:0,right=b?1:0;
        Expect(hits.Count==left+right&&near.Count==left&&far.Count==right);
        Expect((!a||ReferenceEquals(hits[0],first)&&ReferenceEquals(near[0],socket))&&
            (!b||ReferenceEquals(hits[left],second)&&ReferenceEquals(far[0],socket)));
        Record(hits.Count);Record(near.Count);Record(far.Count);
    }
    void HoverPass()
    {
        Expect(index==counts.Length);
        for(int i=0;i<index;i++)Record(counts[i]);
        hits=socket.interactablesHovered;near=first.interactorsHovering;far=second.interactorsHovering;
        HoverLists(false,false);
        manager.HoverEnterUnconditionally(socket,first);
        HoverLists(true,false);
        manager.HoverEnterUnconditionally(socket,second);
        HoverLists(true,true);
        var cursor=hits.GetEnumerator();
        Expect(cursor.MoveNext()&&ReferenceEquals(cursor.Current,first));
        manager.HoverCancel((IXRHoverInteractor)socket,first);
        HoverLists(false,true);
        bool invalidated=false;
        try{cursor.MoveNext();}catch(InvalidOperationException){invalidated=true;}
        Expect(invalidated);
        manager.HoverExit((IXRHoverInteractor)socket,second);
        HoverLists(false,false);
    }

    void TransformPass(){
        // Compare the actual installed package bodies with the same
        // manager selections in an independent player and standalone.
        var scale=new Vector3(.11f,.13f,.08f);
        var origin=new Pose(new Vector3(.18f,.08f,.7f),Quaternion.Euler(10,8,17));
        prop.transform.SetPositionAndRotation(origin.position,origin.rotation);
        prop.transform.localScale=scale;
        prop.useDynamicAttach=false;
        anchor.SetPositionAndRotation(new Vector3(.1f,-.2f,.4f),Quaternion.Euler(2,4,-5));
        var off=support.attachTransform;
        off.SetPositionAndRotation(new Vector3(.4f,.23f,1.15f),Quaternion.Euler(16,-9,10));
        general.OnLink(prop);
        manager.SelectEnter((IXRSelectInteractor)socket,prop);
        Expect(socket.IsSelecting(prop)&&prop.interactorsSelecting.Count==1);
        SelectionLists(true,false);
        general.OnGrab(prop);general.OnGrabCountChanged(prop,origin,scale);
        var update=XRInteractionUpdateOrder.UpdatePhase.Dynamic;
        var late=XRInteractionUpdateOrder.UpdatePhase.OnBeforeRender;
        for(int i=0;i<4;i++){
            anchor.rotation=Quaternion.Euler(i*7,4-i*8,i*13);
            anchor.position+=new Vector3(.001f,.003f,.005f);
            var pose=origin;var size=scale;
            one.Process(prop,update,ref pose,ref size);Variant(pose,size);
            pair.Process(prop,late,ref pose,ref size);Variant(pose,size);
            general.Process(prop,update,ref pose,ref size);Variant(pose,size);
        }
        Expect(!manager.IsSelectPossible(support,prop)&&!manager.CanSelect(support,prop));
        manager.SelectEnter((IXRSelectInteractor)support,prop);
        Expect(!support.hasSelection&&prop.interactorsSelecting.Count==1);
        SelectionLists(true,false);
        manager.SelectEnterUnconditionally(support,prop);
        Expect(support.IsSelecting(prop)&&prop.interactorsSelecting.Count==2);
        SelectionLists(true,true);
        pair.OnGrabCountChanged(prop,origin,scale);
        general.OnGrabCountChanged(prop,origin,scale);
        general.allowTwoHandedScaling=true;
        general.thresholdMoveRatioForScale=.02f;
        for(int i=0;i<9;i++){
            pair.multiSelectPosition=(XRDualGrabFreeTransformer.PoseContributor)(i%3);
            pair.multiSelectRotation=(XRDualGrabFreeTransformer.PoseContributor)(i/3);
            Expect((int)pair.multiSelectRotation==i/3&&(int)pair.multiSelectPosition==i%3);
            general.permittedDisplacementAxes=(XRGeneralGrabTransformer.ManipulationAxes)(1+i%7);
            general.allowTwoHandedRotation=(XRGeneralGrabTransformer.TwoHandedRotationMode)(i%3);
            general.constrainedAxisDisplacementMode=(XRGeneralGrabTransformer.ConstrainedAxisDisplacementMode)(i/3);
            off.position+=new Vector3(.04f,-.03f,.05f);
            off.rotation=Quaternion.Euler(1-i*5,20+i*17,i*7);
            var pose=origin;var size=scale;
            pair.Process(prop,update,ref pose,ref size);Variant(pose,size);
            general.Process(prop,late,ref pose,ref size);Variant(pose,size);
        }
        manager.SelectExit((IXRSelectInteractor)support,prop);
        Expect(!support.hasSelection&&socket.IsSelecting(prop));
        SelectionLists(true,false);
        general.OnGrabCountChanged(prop,origin,scale);
        var finalPose=origin;
        general.Process(prop,update,ref finalPose,ref scale);
        Variant(finalPose,scale);
        manager.SelectExit((IXRSelectInteractor)socket,prop);
        Expect(!prop.isSelected);
        SelectionLists(false,false);
        general.OnUnlink(prop);
    }

    void Geometry(){
        var saved=first.distanceCalculationMode;
        var savedTrigger=surface.isTrigger;
        for(int k=0;k<3;k++){
            first.distanceCalculationMode=(XRBaseInteractable.DistanceCalculationMode)k;
            Expect((int)first.distanceCalculationMode==k);
            for(int i=0;i<9;i++){
                var point=new Vector3(i*.125f,(i%3)*.11f,i*.095f);
                var d=first.GetDistance(point);
                Result(d);
                Expect(d.distanceSqr>=0);
                if(k==1){
                    Expect(XRInteractableUtility.TryGetClosestCollider(first,point,out var other));
                    Result(other);
                }else if(k==2){
                    Expect(XRInteractableUtility.TryGetClosestPointOnCollider(first,point,out var other));
                    Result(other);
                }
            }
            Record(((IXRInteractable)first).GetDistanceSqrToInteractor(socket));
        }
        surface.isTrigger=true;
        Result(first.GetDistance(Vector3.zero));
        Expect(!XRInteractableUtility.TryGetClosestPointOnCollider(first,Vector3.zero,out _));
        surface.isTrigger=savedTrigger;
        first.distanceCalculationMode=saved;
        first.getDistanceOverride=CustomDistance;
        Result(first.GetDistance(new Vector3(1,2,3)));
        Record(first.GetDistanceSqrToInteractor((IXRInteractor)socket));
        Expect(first.getDistanceOverride!=null&&first.GetDistanceSqrToInteractor((IXRInteractor)socket)==81f);
        first.getDistanceOverride=null;
    }
    void Scoring(){
        var current=(IXRTargetFilter)ranking;
        var members=new List<IXRInteractor>();
        ranking.GetLinkedInteractors(members);
        Expect(socket.targetFilter==current&&members.Count==1&&ReferenceEquals(members[0],socket));
        socket.targetFilter=null;
        ranking.GetLinkedInteractors(members);Expect(members.Count==0);
        socket.targetFilter=current;
        Expect(current.canProcess);
        var inputs=new List<IXRInteractable>{second,first};
        var output=new List<IXRInteractable>{first};
        var distance=ranking.GetEvaluator<XRDistanceEvaluator>();
        var gaze=ranking.GetEvaluator<XRAngleGazeEvaluator>();
        Expect(distance!=null&&gaze!=null&&ranking.evaluatorCount==2);
        Record(distance.maxDistance);Record(gaze.maxAngle);
        Point(gaze.gazeTransform.position);
        for(int i=0;i<9;i++){
            distance.maxDistance=.4f+i*.3f;
            gaze.maxAngle=30+i*25;
            Record(gaze.maxAngle);
            foreach(var x in inputs){
                Record(distance.GetWeightedScore(socket,x));Record(gaze.GetWeightedScore(socket,x));
            }
            current.Process(socket,inputs,output);
            Record(output.Count);
            foreach(var x in output)Record(ReferenceEquals(x,first)?1:2);
        }
        distance.weight=AnimationCurve.Linear(0,1,1,-.9f);
        distance.maxDistance=1.1f;
        gaze.enabled=false;
        current.Process(socket,inputs,output);
        Record(output.Count);
        foreach(var x in output)Record(ReferenceEquals(x,first)?1:2);
        distance.weight=AnimationCurve.Linear(0,0,1,0);
        current.Process(socket,inputs,output);Expect(output.Count==2);
        var recent=ranking.AddEvaluator<XRLastSelectedEvaluator>();
        Expect(recent!=null&&recent.filter==ranking);
        ranking.MoveEvaluatorTo(recent,0);
        Expect(ranking.GetEvaluatorAt(0)==recent);
        recent.maxTime=2;
        Record(recent.GetWeightedScore(socket,second));
        manager.SelectEnter((IXRSelectInteractor)socket,second);
        Record(recent.GetWeightedScore(socket,first));Record(recent.GetWeightedScore(socket,second));
        manager.SelectExit((IXRSelectInteractor)socket,second);
        ranking.enabled=false;Expect(!current.canProcess);
        ranking.enabled=true;Record(recent.GetWeightedScore(socket,second));
        ranking.RemoveEvaluator(recent);
        Expect(recent.disposed&&ranking.evaluatorCount==2);
    }

    sealed class DropProbe : IXRDropTransformer {
        public int links,grabs,changes,process,drops,last,unlinks;
        public IXRSelectInteractor exit;
        bool IXRGrabTransformer.canProcess=>true;
        bool IXRDropTransformer.canProcessOnDrop=>true;
        void IXRGrabTransformer.OnLink(XRGrabInteractable item){links++;}
        void IXRGrabTransformer.OnGrab(XRGrabInteractable item){grabs++;}
        void IXRGrabTransformer.OnGrabCountChanged(XRGrabInteractable item,Pose targetPose,Vector3 localScale){changes++;}
        void IXRGrabTransformer.Process(XRGrabInteractable item,XRInteractionUpdateOrder.UpdatePhase phase,
            ref Pose pose,ref Vector3 scale){
            if(item.isSelected){process++;return;}
            last++;
            pose.position+=Vector3.up*.07f;
        }
        void IXRGrabTransformer.OnUnlink(XRGrabInteractable item){unlinks++;}
        void IXRDropTransformer.OnDrop(XRGrabInteractable item,DropEventArgs args){
            drops++;exit=args.selectExitEventArgs.interactorObject;
        }
    }
    DropProbe probe;
    void ListPass(){
        Expect(prop.addDefaultGrabTransformers);
        Expect(prop.GetComponent<XRGeneralGrabTransformer>()!=null);
        Expect(prop.singleGrabTransformersCount==1&&prop.multipleGrabTransformersCount==0);
        Expect(prop.startingSingleGrabTransformers.Count==0&&prop.startingMultipleGrabTransformers.Count==0);
        prop.addDefaultGrabTransformers=false;
        prop.ClearSingleGrabTransformers();
        prop.AddSingleGrabTransformer(general);
        prop.AddSingleGrabTransformer(one);
        prop.AddSingleGrabTransformer(general);
        Expect(prop.singleGrabTransformersCount==2&&ReferenceEquals(prop.GetSingleGrabTransformerAt(0),general));
        prop.MoveSingleGrabTransformerTo(one,0);
        Expect(ReferenceEquals(prop.GetSingleGrabTransformerAt(1),general));
        var values=new List<IXRGrabTransformer>{pair};
        prop.GetSingleGrabTransformers(values);
        Expect(values.Count==2&&ReferenceEquals(values[0],one));
        Expect(prop.RemoveSingleGrabTransformer(general)&&!prop.RemoveSingleGrabTransformer(general));
        prop.AddMultipleGrabTransformer(pair);
        prop.MoveMultipleGrabTransformerTo(general,0);
        prop.GetMultipleGrabTransformers(values);
        Expect(values.Count==2&&ReferenceEquals(values[0],general)&&ReferenceEquals(prop.GetMultipleGrabTransformerAt(1),pair));
        Expect(prop.RemoveMultipleGrabTransformer(general));
        prop.ClearMultipleGrabTransformers();
        prop.ClearSingleGrabTransformers();
        Record(prop.singleGrabTransformersCount);
        Record(prop.multipleGrabTransformersCount);
        // A removal earlier in a buffered snapshot can retain another member
        // until the next flush. Record the raw counts, then finish cleanup.
        prop.RemoveMultipleGrabTransformer(pair);
        prop.RemoveSingleGrabTransformer(one);
        Expect(prop.singleGrabTransformersCount==0&&prop.multipleGrabTransformersCount==0);
        prop.addDefaultGrabTransformers=true;
    }

    void SocketPass(){
        Expect(!prop.isSelected&&prop.singleGrabTransformersCount==1);
        probe=new DropProbe();
        prop.AddSingleGrabTransformer(probe);
        Expect(probe.links==1);
        support.socketScaleMode=SocketScaleMode.Fixed;
        support.fixedScale=new Vector3(.08f,.09f,.12f);
        support.socketSnappingRadius=.2f;
        support.hoverSocketSnapping=true;
        Expect(support.hoverSocketSnapping&&support.socketScaleMode==SocketScaleMode.Fixed);
        Record(support.socketSnappingRadius);Point(support.fixedScale);
        support.attachTransform.SetPositionAndRotation(new Vector3(.3f,.4f,.9f),Quaternion.Euler(13,35,-4));
        manager.SelectEnter((IXRSelectInteractor)support,prop);
        Expect(prop.isSelected&&support.IsSelecting(prop));
        SelectionLists(false,true);
        Record(probe.grabs);
        Expect(prop.singleGrabTransformersCount==3);
    }
    void ObjectPose(){
        PoseSample(new Pose(prop.transform.position,prop.transform.rotation));
        Point(prop.transform.localScale);
        PoseSample(prop.GetTargetPose());
        Point(prop.GetTargetLocalScale());
    }
    void SocketFrames(){
        ObjectPose();
        if(phase==5){
            Expect(probe.changes==1&&probe.process>0);
            Expect(Vector3.Distance(prop.transform.position,support.attachTransform.position)<.0001f);
            Expect(Vector3.Distance(prop.transform.localScale,Vector3.Scale(new Vector3(.11f,.13f,.08f),support.fixedScale))<.0001f);
            support.socketScaleMode=SocketScaleMode.StretchedToFitSize;
            support.targetBoundsSize=new Vector3(.15f,.16f,.17f);
            Point(support.targetBoundsSize);
            support.attachTransform.position+=new Vector3(.03f,.04f,.15f);
        }
        if(phase==7){
            Expect(prop.isSelected&&probe.drops==0);
            manager.SelectExit((IXRSelectInteractor)support,prop);
            Expect(!prop.isSelected&&probe.drops==1&&ReferenceEquals(probe.exit,support));
            SelectionLists(false,false);
        }
        if(phase==9){
            Expect(probe.last==1);
            Expect(prop.RemoveSingleGrabTransformer(probe)&&probe.unlinks==1);
            Expect(!prop.isSelected&&prop.singleGrabTransformersCount==1);
            HoverPass();
            complete=true;
        }
    }

    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0){
                Expect(socket.startingSelectedInteractable==first);
                Expect(entered==1&&socket.IsSelecting(first)&&first.isSelected);
                Snapshots(first,socket);
                anchor.localPosition+=new Vector3(.3f,.1f,0);
                anchor.localRotation=Quaternion.Euler(0,15,0);
                Snapshots(first,socket);
                manager.SelectExit((IXRSelectInteractor)socket,first);
                Expect(exited==1&&!socket.hasSelection);
                Snapshots(first,socket);
                socket.startingSelectedInteractable=second;
                Registration();
                Geometry();
                Scoring();
            }else if(phase==1){
                Expect(!socket.hasSelection&&entered==2&&exited==2);
                primary=socket.interactablesSelected;helper=support.interactablesSelected;
                owners=prop.interactorsSelecting;
                SelectionLists(false,false);
                manager.SelectEnter((IXRSelectInteractor)socket,prop);
                Snapshots(prop,socket);
                Expect(socket.IsSelecting(prop)&&prop.isSelected);
                SelectionLists(true,false);
                var at=prop.GetAttachTransform(socket);
                Point(at.position);Point(at.localPosition);
                anchor.localPosition+=new Vector3(0,.2f,0);
                Snapshots(prop,socket);
                socket.enabled=false;
                Expect(canceled==1&&!socket.hasSelection&&!prop.isSelected);
                SelectionLists(false,false);
                Snapshots(prop,socket);
                socket.enabled=true;
            }else if(phase==2){
                Expect(!socket.hasSelection&&entered==3&&exited==3&&canceled==1);
                Record(entered);Record(exited);Record(canceled);
                TransformPass();
                ListPass();
            }else if(phase==3)SocketPass();
            else SocketFrames();
            phase++;
        }catch(Exception e){failure=e.ToString();Debug.LogError(failure);}
    }
}
