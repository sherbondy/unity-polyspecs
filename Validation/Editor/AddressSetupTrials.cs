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

var active = SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean, saved scene in a private SampleLab project.");
var settings = AddressableAssetSettingsDefaultObject.GetSettings(true);
var group = settings.DefaultGroup;
var schema = group.GetSchema<BundledAssetGroupSchema>();
if (group.entries.Any(e=>!e.AssetPath.StartsWith("Assets/PolySpecsAddressTest/",StringComparison.Ordinal)) ||
    !schema.IncludeInBuild || !schema.IncludeAddressInCatalog || !schema.IncludeGUIDInCatalog ||
    schema.LoadPath.GetValue(settings,false) != AddressableAssetSettings.kLocalLoadPathValue)
    throw new InvalidOperationException("Use an isolated Addressables project with the default local group.");
var folder = "Assets/PolySpecsAddressTest";
if (!AssetDatabase.IsValidFolder(folder))
    AssetDatabase.CreateFolder("Assets","PolySpecsAddressTest");
else if (!File.Exists(folder+"/Crate.prefab"))
    throw new InvalidOperationException("Select an empty project without the test folder.");
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try
{
    var path = folder + "/Ink.asset";
    if (!File.Exists(path))
    {
        var color=new Texture2D(4,4,TextureFormat.RGBA32,false);
        color.SetPixels(Enumerable.Repeat(new Color(0.1f,0.6f,0.4f,1f),16).ToArray());
        color.Apply();
        AssetDatabase.CreateAsset(color,path);
    }
    var ink = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    var surface = folder + "/Ink.mat";
    if(!File.Exists(surface))
    {
        var m = new Material(Shader.Find("Universal Render Pipeline/Unlit")) { mainTexture = ink };
        AssetDatabase.CreateAsset(m,surface);
    }
    var file = folder + "/Crate.prefab";
    if (!File.Exists(file))
    {
        var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
        cube.name="Crate";
        cube.transform.localScale=Vector3.one*.08f;
        cube.AddComponent<AddressCrate>().decal=ink;
        cube.GetComponent<Renderer>().sharedMaterial=AssetDatabase.LoadAssetAtPath<Material>(surface);
        PrefabUtility.SaveAsPrefabAsset(cube,file);
    }
    var badge = folder + "/Extra.asset";
    if (!File.Exists(badge))
    {
        var extra = new Texture2D(128,32,TextureFormat.RGBA32,false);
        extra.Apply();
        AssetDatabase.CreateAsset(extra,badge);
    }
    foreach (var item in new[] { (file,"supply/crate"),(path,"supply/ink"),(badge,"unreferenced") })
    {
        var entry = settings.CreateOrMoveEntry(AssetDatabase.AssetPathToGUID(item.Item1),group);
        entry.address = item.Item2;
        if(item.Item2=="supply/ink")entry.SetLabel("ink-label",true,true);
    }
    AssetDatabase.SaveAssets();
    return new {group=group.Name,entries=group.entries.Count,profile=schema.LoadPath.GetValue(settings,false),
        source=settings.ActivePlayModeDataBuilder.Name};
}
finally
{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene, true);
}
