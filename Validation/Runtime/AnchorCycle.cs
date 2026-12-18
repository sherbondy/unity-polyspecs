using System;
using System.Collections;
using System.IO;
using System.Collections.Generic;
using System.Threading;
using Unity.Collections;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

// Run in a private validation Lens. Only the ID returned by this run's save
// is eligible for erasure. No anchor IDs or room coordinates enter the logs.
public sealed class AnchorCycle : MonoBehaviour
{
    public ARSession session;
    public ARAnchorManager manager;
    public ARPlaneManager planes;
    public int stage, created, removed, nativeFrames, restoredFrames;
    public int deltas,batches,callbacks;
    public int addedWait, restoredWait;
    public int addedState, restoredState, error, cleanup, mode, enumeration;
    public float largestPositionError, largestAngleError;
    public bool finished, isolated;
    ARAnchor target;
    Pose placed;
    bool restoring;

    IEnumerator Start()
    {
        yield return ARSession.CheckAvailability();
        if(ARSession.state==ARSessionState.Unsupported){Fail(1);finished=true;yield break;}
        yield return ARSession.Install();
        while(ARSession.state!=ARSessionState.SessionTracking)yield return null;
        Run();
    }

    void Changed(ARTrackablesChangedEventArgs<ARAnchor> change)
    {
        created+=change.added.Count;
        removed+=change.removed.Count;
    }

    void Fail(int value)
    {
        if(error==0)error=value;
    }

    void Observe()
    {
        if(target==null)return;
        if(restoring)restoredState=(int)target.trackingState;
        else addedState=(int)target.trackingState;
        if(target.trackingState!=TrackingState.Tracking)return;
        if(restoring)restoredFrames++;else nativeFrames++;
        var t=target.transform;
        largestPositionError=Mathf.Max(largestPositionError,Vector3.Distance(t.position,placed.position));
        largestAngleError=Mathf.Max(largestAngleError,Quaternion.Angle(t.rotation,placed.rotation));
    }

    async Awaitable Sample(bool reload)
    {
        restoring=reload;
        for(int i=0;i<360;i++)
        {
            await Awaitable.NextFrameAsync();
            if(reload)restoredWait++;else addedWait++;
            Observe();
            if((reload?restoredFrames:nativeFrames)>=24)break;
        }
    }

    async Awaitable<int> Count(SerializableGuid find)
    {
        var ids=await manager.TryGetSavedAnchorIdsAsync(Allocator.Persistent);
        if(!ids.status.IsSuccess())return -1;
        var keys=ids.value;
        int matches=0;
        try{
            for(int i=0;i<keys.Length;i++)if(keys[i].Equals(find))matches++;
        }finally{keys.Dispose();}
        return matches;
    }

    // Restrict reset to the dedicated, disposable Simulator test Lens.
    bool ExercisePreferences()
    {
        if(Application.isEditor||Application.identifier!="dev.polyspecs.validation.anchorcycle")return false;
        string file=Application.persistentDataPath+"/isolation-"+Guid.NewGuid().ToString("N")+".txt";
        try
        {
            File.WriteAllText(file,"retained");
            PlayerPrefs.SetInt("round",-123456789);
            if(PlayerPrefs.GetFloat("round",1.25f)!=1.25f||PlayerPrefs.GetString("round","missing")!="missing"||
               PlayerPrefs.GetInt("round")!=-123456789)return false;
            PlayerPrefs.SetString("round","42.25");
            if(PlayerPrefs.GetInt("round",-789)!=-789||PlayerPrefs.GetFloat("round",1.25f)!=1.25f||
               PlayerPrefs.GetString("round")!="42.25")return false;
            PlayerPrefs.SetFloat("round",3.75f);
            if(PlayerPrefs.GetInt("round",-789)!=-789||PlayerPrefs.GetFloat("round")!=3.75f||
               PlayerPrefs.GetString("round","missing")!="missing")return false;
            PlayerPrefs.DeleteKey("round");
            if(PlayerPrefs.HasKey("round"))return false;
            PlayerPrefs.SetString("PolySpecs.FileIndex","custom");
            PlayerPrefs.SetString("PolySpecs.Anchors.1/key","personal");
            PlayerPrefs.Save();
            if(!PlayerPrefs.HasKey("PolySpecs.FileIndex")||PlayerPrefs.GetString("PolySpecs.Anchors.1/key")!="personal")
                return false;
            PlayerPrefs.DeleteAll();
            return !PlayerPrefs.HasKey("PolySpecs.FileIndex")&&!PlayerPrefs.HasKey("PolySpecs.Anchors.1/key")&&
                File.ReadAllText(file)=="retained";
        }
        catch(PlayerPrefsException){return false;}
        finally{if(File.Exists(file))File.Delete(file);}
    }

    bool Delta(TrackableId identity,bool added)
    {
        using(var changes=manager.subsystem.GetChanges(Allocator.Temp))
        {
            if(!changes.isCreated||changes.updated.Length!=0)return false;
            if(added)
            {
                if(changes.added.Length!=1||changes.removed.Length!=0)return false;
                var record=changes.added[0];
                if(record.trackableId!=identity||record.trackingState!=target.trackingState||
                   record.sessionId!=session.subsystem.sessionId)return false;
            }
            else if(changes.removed.Length!=1||changes.added.Length!=0||changes.removed[0]!=identity)return false;
        }
        deltas++;
        return true;
    }

    async Awaitable<bool> VerifySave(SerializableGuid key)
    {
        var ids=new NativeArray<TrackableId>(1,Allocator.Persistent);
        try
        {
            ids[0]=target.trackableId;
            var results=await manager.subsystem.TrySaveAnchorsAsync(ids,Allocator.Persistent);
            try
            {
                if(results.Length!=1)return false;
                var item=results[0];
                if(!item.resultStatus.IsSuccess()||!item.savedAnchorGuid.Equals(key)||
                   item.trackableId!=target.trackableId)return false;
                batches++;
                return true;
            }
            finally{results.Dispose();}
        }
        finally{ids.Dispose();}
    }

    void Received(NativeArray<XRLoadAnchorResult> span)
    {
        for(int i=0;i<span.Length;i++)
        {
            var r=span[i];
            if(!r.resultStatus.IsSuccess()||r.xrAnchor.trackableId!=target.trackableId)Fail(22);
            callbacks++;
        }
    }

    async Awaitable<bool> VerifyLoad(SerializableGuid key)
    {
        var ids=new NativeArray<SerializableGuid>(1,Allocator.Persistent);
        try
        {
            ids[0]=key;
            var results=await manager.subsystem.TryLoadAnchorsAsync(ids,Allocator.Persistent,Received);
            try
            {
                if(results.Length!=1||callbacks!=1)return false;
                var item=results[0];
                if(!item.resultStatus.IsSuccess()||!item.savedAnchorGuid.Equals(key)||
                    item.xrAnchor.trackableId!=target.trackableId)return false;
                batches++;
                return true;
            }
            finally{results.Dispose();}
        }
        finally{ids.Dispose();}
    }

    async void Run()
    {
        manager.trackablesChanged.AddListener(Changed);
        var key=default(SerializableGuid);
        bool saved=false;
        try
        {
            stage=1;
            var sessions=new List<XRSessionSubsystem>();
            var providers=new List<XRAnchorSubsystem>();
            var descriptors=new List<XRAnchorSubsystemDescriptor>();
            SubsystemManager.GetSubsystems(sessions);
            SubsystemManager.GetSubsystems(providers);
            SubsystemManager.GetSubsystemDescriptors(descriptors);
            if(sessions.Count!=1||providers.Count!=1||descriptors.Count!=1||
                sessions[0]!=session.subsystem||providers[0]!=manager.subsystem||
                providers[0].subsystemDescriptor!=descriptors[0]||!sessions[0].running||
                !providers[0].running||sessions[0].trackingState!=TrackingState.Tracking){Fail(2);return;}
            if(!manager.descriptor.supportsSaveAnchor||!manager.descriptor.supportsLoadAnchor||
                !manager.descriptor.supportsEraseAnchor||!manager.descriptor.supportsGetSavedAnchorIds){Fail(3);return;}
            var restart=await providers[0].TryStartAsync(CancellationToken.None);
            if(!restart.IsSuccess()){Fail(4);return;}
            mode=(int)planes.currentDetectionMode;
            stage=2;
            var eye=Camera.main.transform;
            placed=new Pose(eye.TransformPoint(new Vector3(.08f,-.18f,1.25f)),eye.rotation*Quaternion.Euler(0,18,0));
            var added=await manager.TryAddAnchorAsync(placed);
            if(!added.status.IsSuccess()){Fail(5);return;}
            target=added.value;
            if(target==null||manager.GetAnchor(target.trackableId)!=target||
               target.sessionId!=sessions[0].sessionId){Fail(6);return;}
            var identity=target.trackableId;
            if(!Delta(identity,true)){Fail(18);return;}
            stage=3;
            await Sample(false);
            stage=4;
            var persist=await manager.TrySaveAnchorAsync(target);
            if(!persist.status.IsSuccess()){Fail(7);return;}
            key=persist.value;
            saved=true;
            if(!await VerifySave(key)){Fail(19);return;}
            stage=5;
            isolated=ExercisePreferences();
            if(!isolated){Fail(17);return;}
            enumeration=await Count(key);
            if(enumeration!=1){Fail(8);return;}
            if(!manager.TryRemoveAnchor(target)){Fail(9);return;}
            target=null;
            await Awaitable.NextFrameAsync();
            if(!Delta(identity,false)){Fail(20);return;}
            stage=6;
            var reloaded=await manager.TryLoadAnchorAsync(key);
            if(!reloaded.status.IsSuccess()){Fail(10);return;}
            target=reloaded.value;
            if(target==null||manager.GetAnchor(target.trackableId)!=target){Fail(11);return;}
            if(!Delta(target.trackableId,true)||!await VerifyLoad(key)){Fail(21);return;}
            stage=7;
            await Sample(true);
        }
        catch(Exception e){Debug.LogError("AR cycle stage "+stage+" "+e.GetType().Name);Fail(90);}
        finally
        {
            if(target!=null)manager.TryRemoveAnchor(target);
            target=null;
            if(saved){
                var erased=await manager.TryEraseAnchorAsync(key);
                if(!erased.IsSuccess())Fail(12);
                else if(await Count(key)!=0)Fail(13);
                else cleanup=1;
            }
            await Awaitable.NextFrameAsync();
            manager.trackablesChanged.RemoveListener(Changed);
            if(created!=2||removed!=2)Fail(14);
            if(nativeFrames<24||restoredFrames<24)Fail(15);
            if(largestPositionError>.03f||largestAngleError>5f)Fail(16);
            finished=true;
        }
    }
}
