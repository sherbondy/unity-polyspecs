using System;
using System.Linq;
using System.Reflection;
using UnityEngine;
using System.IO;
using UnityEngine.Networking;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesHashes {get;private set;}
        internal bool UsesArchive {get;private set;}

        internal bool UsesBundles {get;private set;}

        // Let the engine's managed overloads and validation own the API
        // contract. Stop at Unity's native file, archive and object boundary.
        static bool LoadingCache(Type type)=>type?.FullName=="UnityEngine.AssetBundleLoadingCache"&&
            type.Assembly==typeof(AssetBundle).Assembly;

        static bool ArchiveBody(MethodBase m)
        {
            var t=m.DeclaringType;
            if(t==typeof(Cache))return !m.Name.StartsWith("Cache_",StringComparison.Ordinal);
            if(t==typeof(Caching))return m.IsPublic&&m.GetMethodBody()!=null&&m.Name is
                "AddCache" or "ClearCache" or "ClearCachedVersion" or "ClearOtherCachedVersions" or
                "ClearAllCachedVersions" or "GetCachedVersions" or "GetAllCachePaths" or "IsVersionCached" or
                "MarkAsUsed" or "GetVersionFromCache" or "get_spaceUsed" or "get_spaceAvailable";
            if((LoadingCache(t)||t==typeof(AssetBundle))&&m.Name is "get_memoryBudgetKB" or "set_memoryBudgetKB")
                return true;
            return t==typeof(AssetBundle)&&
            m.Name is "GetAllLoadedAssetBundles" or "ValidateLoadFromStream" or "LoadFromFile" or
                "LoadFromFileAsync" or "LoadFromMemory" or "LoadFromMemoryAsync" or "LoadFromStream" or
                "LoadFromStreamAsync" or "LoadAsset" or "LoadAssetAsync" or "LoadAssetWithSubAssets" or
                "LoadAssetWithSubAssetsAsync" or "LoadAllAssets" or "LoadAllAssetsAsync" or "ConvertObjects" or
                "RecompressAssetBundleAsync" or "get_mainAsset" or "AllAssetNames";
        }

        string BundleCall(MethodBase m,Type t,string name,string self,string arguments)
        {
            if(t==typeof(CachedAssetBundle)||t==typeof(BuildCompression)||t==typeof(UnityWebRequestAssetBundle))
                return null;
            if(t!=typeof(AssetBundle)&&t!=typeof(AssetBundleRequest)&&t!=typeof(AssetBundleCreateRequest)&&
                t!=typeof(AssetBundleUnloadOperation)&&t!=typeof(AssetBundleRecompressOperation)&&
                t!=typeof(AssetBundleManifest)&&t!=typeof(Cache)&&t!=typeof(Caching)&&
                !LoadingCache(t)&&t!=typeof(DownloadHandlerAssetBundle))return null;
            UsesBundles=UsesArchive=UsesHashes=UsesInt64=UsesScenes=UsesMeshes=UsesPixels=UsesFiles=true;
            Storage??=new Newtonsoft.Json.Linq.JObject();
            if(t==typeof(AssetBundle)&&m.IsGenericMethod&&name.StartsWith("Load",StringComparison.Ordinal))
                bundleTypes.Add(m.GetGenericArguments()[0]);
            if(t==typeof(DownloadHandlerAssetBundle)){
                UsesWeb=true;
                LinkWebOwnership(t,name);
            }
            if(ArchiveBody(m))
                return "R.run("+Id(m)+","+(m.IsStatic?arguments:"["+self+"].concat("+arguments+")")+")";
            var extra="null";
            if(t==typeof(AssetBundle)&&name.StartsWith("LoadFromStream",StringComparison.Ordinal)){
                // Dispatch to any compiled seekable Stream, including custom
                // implementations. Never assume the MemoryStream layout.
                int Slot(string member,params Type[] p)=>VirtualSlot(typeof(Stream).GetMethod(member,p));
                extra="["+Slot("get_Length")+","+Slot("Seek",typeof(long),typeof(SeekOrigin))+","+
                    Slot("Read",typeof(byte[]),typeof(int),typeof(int))+"]";
            }
            if(t==typeof(DownloadHandlerAssetBundle)&&m.IsConstructor)
                extra=Quote(m.GetParameters()[1].ParameterType.Name);
            return "R.bundles.call("+Quote(TypeKey(t))+","+Quote(name)+","+self+","+arguments+","+extra+")";
        }

        string ArchiveCall(MethodBase m,Type t,string name,string self,string arguments)
        {
            if(t!=typeof(Hash128))return BundleCall(m,t,name,self,arguments);
            UsesHashes=UsesInt64=true;
            var kind="value";
            var layout="null";
            if(name is "Compute" or "Append"){
                UsesArchive=true;
                var source=m.GetParameters()[0].ParameterType;
                if(source.IsPointer){kind="address";EnableAddresses();}
                else if(source==typeof(string))kind="text";
                else {
                    if(!source.IsByRef&&(source.IsArray||source.IsGenericType)){
                        kind="collection";
                        if(source.Namespace=="Unity.Collections")UsesBuffers=true;
                    }
                    layout=RawLayout(m.IsGenericMethod?m.GetGenericArguments()[0]:source,false)??"null";
                }
            }
            return "R.hashes.call("+Quote(name)+","+self+","+arguments+","+Quote(kind)+","+layout+")";
        }
    }
}
