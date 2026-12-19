using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.AddressableAssets;
using UnityEditor.AddressableAssets.Settings;
using UnityEditor.AddressableAssets.Settings.GroupSchemas;

var original=SceneManager.GetActiveScene();
if (new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name!="Levels" || !Application.isBatchMode ||
    Application.isPlaying || SceneManager.sceneCount!=1 || original.isDirty)
    throw new InvalidOperationException("Use a clean scene in the private Levels project.");
var settings=AddressableAssetSettingsDefaultObject.GetSettings(true);
var group=settings.DefaultGroup;
var schema=group.GetSchema<BundledAssetGroupSchema>();
const string folder="Assets/PolySpecsLevels";
if(!schema.IncludeInBuild || !schema.IncludeAddressInCatalog || !schema.IncludeGUIDInCatalog ||
   !schema.IncludeLabelsInCatalog || schema.LoadPath.GetValue(settings,false)!=AddressableAssetSettings.kLocalLoadPathValue ||
   group.entries.Any(e=>!e.AssetPath.StartsWith(folder+"/", StringComparison.Ordinal)))
    throw new InvalidOperationException("Use an empty local group.");
if (!AssetDatabase.IsValidFolder(folder))AssetDatabase.CreateFolder("Assets","PolySpecsLevels");
foreach (var name in new[]{"Quarry","Jetty","Unused"})
{
    string path=folder+"/"+name+".unity";
    if(!File.Exists(path))
    {
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
        try
        {
            SceneManager.SetActiveScene(scene);
            var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name=name+" marker";
            go.transform.localPosition=new Vector3(name=="Quarry"?-.12f:.12f,.2f,1.5f);
            go.transform.localScale=Vector3.one*.08f;
            var marker=go.AddComponent<LandfallMarker>();
            marker.delivery=name=="Quarry"?3:7;
            marker.origin=go.transform;
            if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Cannot save level");
        }
        finally
        {
            SceneManager.SetActiveScene(original);
            EditorSceneManager.CloseScene(scene,true);
        }
    }
    var entry=settings.CreateOrMoveEntry(AssetDatabase.AssetPathToGUID(path),group);
    entry.address="port/"+name;
    entry.SetLabel("coast",name!="Unused",true);
}
AssetDatabase.SaveAssets();
if(EditorBuildSettings.scenes.Any(s=>s.path.StartsWith(folder+"/")))throw new Exception("Do not add these scenes to Build Settings.");
return new { entries=group.entries.Count,builder=settings.ActivePlayModeDataBuilder.Name,
    package=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(AddressableAssetSettings).Assembly).version };
