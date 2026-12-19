using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.AddressableAssets;
using UnityEditor.AddressableAssets.Settings;
using UnityEditor.AddressableAssets.Settings.GroupSchemas;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;

if (new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name!="Catalog" || !Application.isBatchMode ||
    Application.isPlaying || SceneManager.sceneCount!=1 || SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Open a clean scene in the private Catalog test project.");
var settings=AddressableAssetSettingsDefaultObject.GetSettings(true);
var group=settings.DefaultGroup;
var schema=group.GetSchema<BundledAssetGroupSchema>();
const string folder="Assets/PolySpecsShelf";
if(!schema.IncludeInBuild||!schema.IncludeAddressInCatalog||!schema.IncludeGUIDInCatalog||!schema.IncludeLabelsInCatalog||
    schema.LoadPath.GetValue(settings,false)!=AddressableAssetSettings.kLocalLoadPathValue||
    group.entries.Any(e=>!e.AssetPath.StartsWith(folder+"/",StringComparison.Ordinal)))
    throw new InvalidOperationException("Use an empty, local Addressables group.");
if (!AssetDatabase.IsValidFolder(folder))AssetDatabase.CreateFolder("Assets","PolySpecsShelf");
if (!AssetDatabase.IsValidFolder(folder+"/Extras"))AssetDatabase.CreateFolder(folder,"Extras");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
var initial=SceneManager.GetActiveScene();
SceneManager.SetActiveScene(scene);
try
{
    var marker=folder+"/Shelf.mat";
    if(!File.Exists(marker)){
        var shader=Shader.Find("Unlit/Color");
        if(!shader)throw new Exception("Use a project with the built-in Unlit/Color shader.");
        AssetDatabase.CreateAsset(new Material(shader){color=new Color(.46f,.82f,.65f,1f)},marker);
    }
    for(int i=0;i<4;i++){
        string name=new[]{"Apple","Berry","Cedar","Unused"}[i];
        string file=folder+"/"+name+".prefab";
        if(!File.Exists(file)){
            var item=GameObject.CreatePrimitive(PrimitiveType.Cube);
            item.name=name;
            item.transform.localScale=Vector3.one*(.01f*(i+1));
            item.GetComponent<MeshRenderer>().sharedMaterial=AssetDatabase.LoadAssetAtPath<Material>(marker);
            PrefabUtility.SaveAsPrefabAsset(item,file);
            UnityEngine.Object.DestroyImmediate(item);
        }
        var entry=settings.CreateOrMoveEntry(AssetDatabase.AssetPathToGUID(file),group);
        entry.address="supply/"+name;
        entry.SetLabel("red",i<=1,true);
        entry.SetLabel("blue",i==1||i==2,true);
    }
    foreach(var name in new[]{"Delta","Estuary"}){
        string path=folder+"/Extras/"+name+".txt";
        if(!File.Exists(path)){
            File.WriteAllText(path,name);
            AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
        }
    }
    var notes=settings.CreateOrMoveEntry(AssetDatabase.AssetPathToGUID(folder+"/Extras"),group);
    notes.address="supply/notes";
    notes.SetLabel("routes",true,true);
    AssetDatabase.SaveAssets();
    return new {entries=group.entries.Count,builder=settings.ActivePlayModeDataBuilder.Name,
        package=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(AddressableAssetSettings).Assembly).version};
}
finally
{
    SceneManager.SetActiveScene(initial);
    EditorSceneManager.CloseScene(scene,true);
}
