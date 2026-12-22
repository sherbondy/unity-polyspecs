using UnityEngine;
using UnityEngine.Rendering;
using UnityEditor;
using System;
using UnityEngine.SceneManagement;
if(!Application.isBatchMode||Application.isPlaying||!Application.dataPath.EndsWith("/.work/Unity67/Hall/Assets",StringComparison.Ordinal)||
   SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)throw new InvalidOperationException("Private blank fixture required");
var original=GraphicsSettings.defaultRenderPipeline;
if(QualitySettings.renderPipeline||original&&AssetDatabase.GetAssetPath(original)!="Assets/RenderProfile/Game.asset")
    throw new InvalidOperationException("Check pipeline");
GraphicsSettings.defaultRenderPipeline=null;
AssetDatabase.SaveAssets();
return new{ok=!GraphicsSettings.currentRenderPipeline};
