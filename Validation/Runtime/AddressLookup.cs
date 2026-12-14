using System.Collections;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;

public sealed class AddressLookup : MonoBehaviour
{
    public string key="supply/ink";
    public AssetReferenceGameObject crate;
    public int checks,callbacks;
    public bool complete;
    public string failure;

    void Require(bool ok,string message)
    {
        checks++;
        if (!ok && string.IsNullOrEmpty(failure)) failure=message;
    }

    void Delivered(AsyncOperationHandle handle)
    {
        if (handle.IsDone && handle.Status==AsyncOperationStatus.Succeeded) callbacks++;
    }

    IEnumerator Start()
    {
        var first=Addressables.LoadAssetAsync<Texture2D>(key);
        AsyncOperationHandle any=first;
        any.Completed+=Delivered;
        yield return any;
        yield return null;
        Require(any.IsValid() && any.Result==first.Result && callbacks==1,"untyped callback");
        var back=any.Convert<Texture2D>();
        Require(back.Equals(first) && back.Result==first.Result,"convert");
        var byGuid=Addressables.LoadAssetAsync<GameObject>(crate);
        yield return byGuid;
        Require(byGuid.Result && byGuid.Result.GetComponent<AddressCrate>().decal==back.Result,"load by reference");
        var byKey=Addressables.LoadAssetAsync<GameObject>(crate.RuntimeKey);
        Require(byKey.WaitForCompletion()==byGuid.Result,"warm WaitForCompletion");
        Addressables.Release(byKey);
        Addressables.Release(any);
        Addressables.Release(byGuid);
        yield return null;
        yield return null;
        Require(!any.IsValid() && !first.IsValid() && !back.IsValid(),"converted handle retirement");
        var later=Addressables.LoadAssetAsync<Texture2D>(key);
        later.CompletedTypeless+=Delivered;
        later.CompletedTypeless-=Delivered;
        var item=later.WaitForCompletion();
        Require(item && item.width==4 && item.height==4,"cold WaitForCompletion");
        yield return null;
        Require(later.IsDone && callbacks==2,"untyped callback count "+callbacks);
        later.Release();
        Require(!later.IsValid(),"released");
        complete=true;
    }
}
