// Run before Audit2D and BuildSamples2D in a private sample project.
// In a batch editor keep the player loop ticking while the baker is busy.
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs.Editor;

if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||VfxBaker.Busy)
    throw new InvalidOperationException("Begin with a clean sample and wait for import to finish.");
var enabled=EditorBuildSettings.scenes.Where(s=>s.enabled).ToArray();
var name=Path.GetFileNameWithoutExtension(enabled.First().path);
if(!((name=="Init"&&enabled.Length==5)||(name=="MainMenu"&&enabled.Length==4)))
    throw new InvalidOperationException("Expected the original Gem Hunter Match or Happy Harvest build order.");
// The active scene initializes the render pipeline used by preview cameras.
// A fresh project can still have the empty Unity template scene open.
if(SceneManager.GetActiveScene().path!=enabled[0].path)
    EditorSceneManager.OpenScene(enabled[0].path,OpenSceneMode.Single);
VfxBaker.Begin(includeBuildScenes:true);
return new{VfxBaker.Status,VfxBaker.Busy,VfxBaker.Cached};
