#if UNITY_6000_7_OR_NEWER
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;

namespace PolySpecs.Editor
{
    internal static class RetiredModule
    {
        // uGUI removed the obsolete TouchInputModule. Older scenes store either
        // a reference to UnityEngine.UI.dll or the later uGUI MonoScript asset.
        // A null entry alone never identifies a retired component.
        const string AssemblyRef="  m_Script: {fileID: 1997211142, guid: f5f67c52d1564df4a8936ccd202a3bd8, type: 3}";
        const string SourceRef="  m_Script: {fileID: 11500000, guid: 2d49b7c1bcd2e07499844da127be038d, type: 3}";

        internal static bool Covered(GameObject go,int index)
        {
            if(!go.scene.IsValid()||!go.scene.isLoaded||string.IsNullOrEmpty(go.scene.path)||
                !go.TryGetComponent<EventSystem>(out var system)||!system.isActiveAndEnabled)return false;
            var module=go.GetComponents<BaseInputModule>().FirstOrDefault(m=>m&&m.isActiveAndEnabled);
            if(!(module is StandaloneInputModule)&&!(module is InputSystemUIInputModule))return false;
            using var row=new SerializedObject(go);
            var components=row.FindProperty("m_Component");
            if(components==null||index<0||index>=components.arraySize)return false;
            var slot=components.GetArrayElementAtIndex(index).FindPropertyRelative("component");
            if(slot==null||slot.objectReferenceValue!=null||slot.objectReferenceEntityIdValue==EntityId.None)return false;
            var target=GlobalObjectId.GetGlobalObjectIdSlow(slot.objectReferenceEntityIdValue);
            var owner=GlobalObjectId.GetGlobalObjectIdSlow(go);
            if(target.targetPrefabId!=0||owner.targetPrefabId!=0||target.targetObjectId==0||owner.targetObjectId==0||
                !target.assetGUID.Equals(owner.assetGUID)||target.assetGUID.ToString()!=AssetDatabase.AssetPathToGUID(go.scene.path))
                return false;
            try
            {
                using var reader=File.OpenText(FileUtil.GetPhysicalPath(go.scene.path));
                return Match(reader,target.targetObjectId,owner.targetObjectId);
            }
            catch(IOException){return false;}
            catch(UnauthorizedAccessException){return false;}
        }

        internal static bool Match(TextReader reader,ulong target,ulong owner)
        {
            if(reader.ReadLine()!="%YAML 1.1")return false;
            var header="--- !u!114 &"+target;
            var reference="  m_GameObject: {fileID: "+owner+"}";
            string line;
            while((line=reader.ReadLine())!=null&&line!=header){}
            if(line==null||reader.ReadLine()!="MonoBehaviour:")return false;
            bool linked=false,known=false,automatic=false;
            while((line=reader.ReadLine())!=null&&!line.StartsWith("--- ",StringComparison.Ordinal))
            {
                if(line.StartsWith("  m_GameObject:",StringComparison.Ordinal)){
                    if(linked||line!=reference)return false;
                    linked=true;
                }else if(line.StartsWith("  m_Script:",StringComparison.Ordinal)){
                    if(known||line!=AssemblyRef&&line!=SourceRef)return false;
                    known=true;
                }else if(line.StartsWith("  m_ForceModuleActive:",StringComparison.Ordinal)){
                    if(automatic||line!="  m_ForceModuleActive: 0")return false;
                    automatic=true;
                }
            }
            return linked&&known&&automatic;
        }
    }
}
#endif
