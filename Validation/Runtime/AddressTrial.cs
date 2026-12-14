using System.Collections;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;

public sealed class AddressTrial : MonoBehaviour
{
    public AssetReferenceGameObject crate;
    public int checks, callbacks, retired;
    public bool complete, delayed;
    public string failure;

    void Require(bool ok,string message)
    {
        checks++;
        if (!ok && string.IsNullOrEmpty(failure)) failure = message;
    }

    void Loaded(AsyncOperationHandle<GameObject> handle)
    {
        if (handle.IsDone && handle.Status==AsyncOperationStatus.Succeeded && handle.Result) callbacks++;
    }

    void Retired(AsyncOperationHandle handle)
    {
        retired++;
    }

    IEnumerator Start()
    {
        var first = Addressables.LoadAssetAsync<GameObject>("supply/crate");
        var second = Addressables.LoadAssetAsync<GameObject>("supply/crate");
        first.Completed += Loaded;
        second.Completed += Loaded;
        second.Completed -= Loaded;
        Require(first.IsValid() && second.IsValid(),"two load handles");
        yield return first;
        yield return second;
        Require(first.IsDone && first.Status==AsyncOperationStatus.Succeeded,"completion");
        Require(first.OperationException==null && first.PercentComplete==1,"status and progress");
        Require(first.Result && second.Result==first.Result,"shared prefab");
        Require(callbacks==1,"completion and removal");
        first.Completed += Loaded;
        delayed=callbacks==1;
        yield return null;
        yield return null;
        Require(delayed && callbacks==2,"late completion");
        var paint=Addressables.LoadAssetAsync<Texture2D>("supply/ink");
        yield return paint;
        var prototype=first.Result.GetComponent<AddressCrate>();
        Require(paint.Status==AsyncOperationStatus.Succeeded && paint.Result.width==4 && paint.Result.height==4,"decal");
        Require(prototype.decal==paint.Result && prototype.serial==0,"shared dependency");
        var byLabel=Addressables.LoadAssetAsync<Texture2D>("ink-label");
        yield return byLabel;
        Require(byLabel.Result==paint.Result,"label");
        byLabel.Release();
        Require(!byLabel.IsValid() && paint.IsValid(),"struct release");
        var place=new Vector3(-.2f,.1f,.8f);
        var rotation=Quaternion.Euler(0,45,0);
        var spawned=Addressables.InstantiateAsync("supply/crate",place,rotation,transform);
        yield return spawned;
        var obj=spawned.Result;
        Require(spawned.Status==AsyncOperationStatus.Succeeded && obj && obj!=first.Result,"instance");
        Require(obj.transform.parent==transform && Vector3.Distance(obj.transform.position,place)<.0001f,"world placement");
        Require(Quaternion.Angle(obj.transform.rotation,rotation)<.1f,"rotation");
        var part=obj.GetComponent<AddressCrate>();
        Require(part.awake && part.serial==1 && part.decal==paint.Result,"decal and Awake");
        var detached=Addressables.InstantiateAsync("supply/crate",transform,false,false);
        yield return detached;
        Require(detached.Result && detached.Result!=obj && detached.Result.transform.parent==transform,"second instance");
        var other=detached.Result;
        Require(Addressables.ReleaseInstance(detached),"release by handle");
        yield return null;
        Require(!other && !detached.IsValid() && obj,"destroy only one");
        first.Destroyed+=Retired;
        Addressables.Release(first);
        Require(second.IsValid() && second.Result,"one load remains");
        // Initialization can wrap the first load. A live direct handle
        // shares the operation. A completed wrapper has its own lifetime.
        Require(first.IsValid() ? retired==0 : retired==1,"initialization handle");
        var warm=Addressables.LoadAssetAsync<GameObject>("supply/crate");
        var again=Addressables.LoadAssetAsync<GameObject>("supply/crate");
        yield return warm;
        yield return again;
        Require(warm.Equals(again) && warm.Result==again.Result,"warm operation reuse");
        var copy=warm;
        warm.Release();
        Require(!warm.IsValid() && copy.IsValid() && again.IsValid(),"copy and release");
        Addressables.Release(again);
        Addressables.Release(second);
        Require(obj && part.decal==paint.Result,"surviving instance");
        Addressables.Release(paint);
        Require(part.decal && part.decal.width==4,"surviving dependency");
        Require(Addressables.ReleaseInstance(obj),"release by object");
        yield return null;
        yield return null;
        Require(!obj && !spawned.IsValid() && !second.IsValid() && !paint.IsValid(),"all handles invalidated");
        Require(retired==1,"destroyed callback");
        var reload=Addressables.LoadAssetAsync<GameObject>("supply/crate");
        yield return reload;
        Require(reload.IsValid() && reload.Result && !second.IsValid(),"fresh generation");
        Addressables.Release(reload.Result);
        yield return null;
        Require(!reload.IsValid() && reload.IsDone,"release by asset");
        Require(crate!=null && crate.RuntimeKeyIsValid() && !crate.IsValid(),"Inspector reference");
        var item=crate.LoadAssetAsync();
        yield return item;
        Require(item.Result && crate.IsDone && crate.Asset==item.Result && crate.OperationHandle.IsValid(),"reference load");
        var third=crate.InstantiateAsync(transform);
        yield return third;
        Require(third.Result && third.Result.GetComponent<AddressCrate>().serial==1,"reference instance");
        crate.ReleaseInstance(third.Result);
        crate.ReleaseAsset();
        yield return null;
        Require(!item.IsValid() && !crate.IsValid() && !third.IsValid(),"reference release");
        complete=true;
    }
}
