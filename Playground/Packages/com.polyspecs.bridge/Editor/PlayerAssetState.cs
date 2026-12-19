using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    // This hook is dormant during ordinary Unity builds. In an opted-in
    // export, read the asset state after preprocessors have run. Reopening
    // the scene in the editor can populate or mutate those assets again.
    internal sealed class PlayerAssetCapture : IPreprocessBuildWithReport
    {
        public int callbackOrder=>int.MaxValue;
        public void OnPreprocessBuild(UnityEditor.Build.Reporting.BuildReport report)
        {
            PlayerAssetState.Active?.Read();
        }
    }

    // A cached scene may exist in the desktop player even when none of its
    // build callbacks ran. Verify coverage before trusting the asset snapshot.
    internal sealed class PlayerSceneCapture : IProcessSceneWithReport
    {
        public int callbackOrder=>int.MaxValue;
        public void OnProcessScene(UnityEngine.SceneManagement.Scene scene,UnityEditor.Build.Reporting.BuildReport report)
        {
            if(report!=null)PlayerAssetState.Active?.RecordScene(scene.path);
        }
    }

    // A scene processor may populate an asset that a preprocessor cleared.
    // Capture the final data at the beginning of postprocessing, before the
    // Editor restores the authoring scenes and their view-dependent state.
    internal sealed class PlayerAssetFinalization : IPostprocessBuildWithReport
    {
        public int callbackOrder=>int.MinValue;
        public void OnPostprocessBuild(UnityEditor.Build.Reporting.BuildReport report)
        {
            PlayerAssetState.Active?.Complete();
        }
    }

    internal sealed class PlayerAssetState : IDisposable
    {
        internal static PlayerAssetState Active;
        internal readonly PlayerOrder Order=new PlayerOrder();
        readonly string[] scenes;
        readonly HashSet<string> processed=new HashSet<string>(StringComparer.Ordinal);
        internal void RecordScene(string path)
        {
            if(Captured&&!Completed&&!string.IsNullOrEmpty(path))processed.Add(path);
        }
        internal string MissingScene=>Array.Find(scenes,path=>!processed.Contains(path));
        readonly Dictionary<Object,SerializedObject> records=new Dictionary<Object,SerializedObject>();
        readonly Dictionary<Texture2D,Image> images=new Dictionary<Texture2D,Image>();
        internal bool Captured {get;private set;}
        internal PlayerAssetState(string[] paths){scenes=paths;}

        // Only retain CPU images from the scene dependency graph, and only
        // while building. No importer is changed or asset written to disk.
        sealed class Image
        {
            readonly byte[] bytes;
            readonly int width,height,levels;
            readonly TextureFormat format;
            readonly bool linear;
            readonly TextureWrapMode u,v,w;
            readonly FilterMode filter;
            readonly float bias;
            readonly int aniso;
            internal Texture2D copy;
            internal Image(Texture2D t)
            {
                width=t.width;height=t.height;format=t.format;levels=t.mipmapCount;linear=!t.isDataSRGB;
                u=t.wrapModeU;v=t.wrapModeV;w=t.wrapModeW;filter=t.filterMode;bias=t.mipMapBias;aniso=t.anisoLevel;
                if(width>0&&height>0)bytes=t.GetRawTextureData();
            }
            internal Texture2D Resolve(Texture2D t)
            {
                if(copy)return copy;
                if(width==t.width&&height==t.height&&levels==t.mipmapCount&&format==t.format&&t.isReadable&&
                    t.isDataSRGB!=linear&&t.wrapModeU==u&&t.wrapModeV==v&&t.wrapModeW==w&&filter==t.filterMode&&
                    bias==t.mipMapBias&&aniso==t.anisoLevel&&SameBytes(t))return t;
                copy=new Texture2D(Math.Max(width,1),Math.Max(height,1),format,Math.Max(1,levels),linear){
                    hideFlags=HideFlags.HideAndDontSave,name=t.name,wrapModeU=u,wrapModeV=v,wrapModeW=w,
                    filterMode=filter,mipMapBias=bias,anisoLevel=aniso
                };
                if(bytes!=null)copy.LoadRawTextureData(bytes);
                else copy.LoadRawTextureData(new byte[copy.GetRawTextureData<byte>().Length]);
                copy.Apply(false);
                return copy;
            }
            bool SameBytes(Texture2D t)
            {
                if(bytes==null)return true;
                var now=t.GetRawTextureData<byte>();
                if(now.Length!=bytes.Length)return false;
                for(int i=0;i<now.Length;i++)if(now[i]!=bytes[i])return false;
                return true;
            }
            internal bool Empty=>width==0||height==0;
        }

        internal void Read()
        {
            if(Captured)throw new InvalidOperationException("Nested asset preparation is unsupported.");
            Snapshot();
            Captured=true;
        }
        internal void Complete()
        {
            if(!Captured)throw new InvalidOperationException("Unity skipped player asset preparation.");
            Snapshot();
            Completed=true;
        }
        internal bool Completed {get;private set;}
        void Snapshot()
        {
            var paths=new HashSet<string>(AssetDatabase.GetDependencies(scenes,true),StringComparer.Ordinal);
            bool Used(Object asset)=>asset&&EditorUtility.IsPersistent(asset)&&paths.Contains(AssetDatabase.GetAssetPath(asset));
            foreach(var obj in Resources.FindObjectsOfTypeAll<ScriptableObject>())
                if(Used(obj)){
                    if(records.TryGetValue(obj,out var previous))previous.Dispose();
                    records[obj]=new SerializedObject(obj);
                }
            foreach(var t in Resources.FindObjectsOfTypeAll<Texture2D>())
                if(Used(t)&&t.isReadable&&t.width<=4096&&t.height<=4096&&
                    (t.width==0||t.height==0||t.GetRawTextureData<byte>().Length<=16777216))
                    images[t]=new Image(t);
        }
        internal Texture2D Source(Texture2D t,out bool empty)
        {
            empty=false;
            if(!images.TryGetValue(t,out var image))return t;
            empty=image.Empty;
            return image.Resolve(t);
        }
        internal object Original(ScriptableObject asset,SerializedObject current,string name,Type type,object fallback)
        {
            if(!records.TryGetValue(asset,out var saved))return fallback;
            // SerializedObject represents a snapshot until Update. Never
            // apply it back to the authoring asset.
            using var prior=saved.FindProperty(name);
            using var present=current.FindProperty(name);
            if(prior==null||present==null||SerializedProperty.DataEquals(prior,present))return fallback;
            return Value(prior,type);
        }
        static object Value(SerializedProperty property,Type type)
        {
            if(property.isArray&&property.propertyType!=SerializedPropertyType.String){
                var element=type.IsArray?type.GetElementType():type.GetGenericArguments()[0];
                var n=property.arraySize;
                var list=type.IsArray?Array.CreateInstance(element,n):(IList)Activator.CreateInstance(type);
                for(int i=0;i<n;i++){
                    using var item=property.GetArrayElementAtIndex(i);
                    var value=Value(item,element);
                    if(type.IsArray)list[i]=value;else list.Add(value);
                }
                return list;
            }
            if(type.IsEnum)return Enum.ToObject(type,property.longValue);
            var boxed=property.boxedValue;
            if(boxed==null||type.IsInstanceOfType(boxed))return boxed;
            if(type.IsPrimitive)return Convert.ChangeType(boxed,type,CultureInfo.InvariantCulture);
            throw new InvalidDataException("Cannot read the player value of "+property.propertyPath+" as "+type.Name);
        }
        public void Dispose()
        {
            if(Active==this)Active=null;
            foreach(var entry in records.Values)entry.Dispose();
            foreach(var image in images.Values)if(image.copy)Object.DestroyImmediate(image.copy);
            records.Clear();images.Clear();
        }
    }
}
