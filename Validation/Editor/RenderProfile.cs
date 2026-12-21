using UnityEngine.Rendering.Universal;
using System;
using System.Linq;
using System.Reflection;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEditor;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/Unity67/Hall/Assets",StringComparison.Ordinal)||Application.isPlaying||
    SceneManager.GetActiveScene().isDirty||SceneManager.sceneCount!=1)throw new InvalidOperationException("Use the blank fixture project.");

const string folder="Assets/RenderProfile";
const string profile=folder+"/Game.asset",renderer=folder+"/Renderer.asset";
if(!AssetDatabase.IsValidFolder(folder)){
    if(GraphicsSettings.defaultRenderPipeline||QualitySettings.renderPipeline)throw new InvalidOperationException("Unexpected pipeline.");
    if(string.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets","RenderProfile")))throw new InvalidOperationException();
    var data=ScriptableObject.CreateInstance<UniversalRendererData>();
    AssetDatabase.CreateAsset(data,renderer);
    var pipeline=UniversalRenderPipelineAsset.Create(data);
    pipeline.supportsHDR=false;
    pipeline.msaaSampleCount=1;
    pipeline.useSRPBatcher=true;
    AssetDatabase.CreateAsset(pipeline,profile);
    AssetDatabase.SaveAssets();
}
var current=AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(profile);
if(!current||GraphicsSettings.defaultRenderPipeline&&GraphicsSettings.defaultRenderPipeline!=current)throw new InvalidOperationException();
GraphicsSettings.defaultRenderPipeline=current;
AssetDatabase.SaveAssets();
AssetDatabase.Refresh();
return new {ok=GraphicsSettings.currentRenderPipeline==current,asset=AssetDatabase.GetAssetPath(current),
    render=AssetDatabase.GetAssetPath(AssetDatabase.LoadAssetAtPath<UniversalRendererData>(renderer)),
    release=UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(UniversalRenderPipelineAsset).Assembly).version};
