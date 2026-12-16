using UnityEngine.Audio;
using System.Reflection;
using System.Linq;
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var active=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||active.isDirty||SceneManager.sceneCount!=1||
    active.path!="Assets/Compatibility/Stage.unity"||!Application.dataPath.EndsWith("/.work/CompatLab/Assets"))
    throw new Exception("Use the clean compatibility lab.");
var path="Assets/Compatibility/Ticker.unity";
if(File.Exists(path))return "Scene already exists";
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
try{
    SceneManager.SetActiveScene(scene);
    new GameObject("Viewer").AddComponent<Camera>().tag="MainCamera";
    var trial=new GameObject("Client").AddComponent<TickerTrial>();
    const string mixerPath="Assets/Compatibility/Ticker.mixer";
    AudioMixer mixer=AssetDatabase.LoadAssetAtPath<AudioMixer>(mixerPath);
    if(!mixer){
        // The editor exposes mixer creation through its Audio window's
        // controller. No internal Unity type is referenced by the game.
        const BindingFlags flags=BindingFlags.Static|BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
        var t=AppDomain.CurrentDomain.GetAssemblies().Select(a=>a.GetType("UnityEditor.Audio.AudioMixerController")).First(type=>type!=null);
        mixer=(AudioMixer)t.GetMethod("CreateMixerControllerAtPath",flags).Invoke(null,new object[]{mixerPath});
        var group=t.GetProperty("masterGroup",flags).GetValue(mixer);
        var id=group.GetType().GetMethod("GetGUIDForVolume",flags).Invoke(group,null);
        var source=t.Assembly.GetType("UnityEditor.Audio.AudioGroupParameterPath");
        var parameter=Activator.CreateInstance(source,flags,null,new[]{group,id},null);
        t.GetMethod("AddExposedParameter",flags).Invoke(mixer,new[]{parameter});
        EditorUtility.SetDirty(mixer);
        AssetDatabase.SaveAssets();
    }
    trial.mixer=mixer;
    using(var obj=new SerializedObject(mixer)){
        var items=obj.FindProperty("m_ExposedParameters");
        if(items.arraySize!=1)throw new Exception("Expected an exposed mixer control.");
        trial.gain=items.GetArrayElementAtIndex(0).FindPropertyRelative("name").stringValue;
    }
    if(!EditorSceneManager.SaveScene(scene,path))throw new Exception("Scene save");
    return path;
}finally{
    SceneManager.SetActiveScene(active);
    EditorSceneManager.CloseScene(scene,true);
}
