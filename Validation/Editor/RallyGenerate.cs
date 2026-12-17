// Copy Validation/Fixtures/Rally.inputactions to Assets first. Run before
// adding RallyTrial.cs to the test project. Keep Unity's output unmodified.
using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Editor;

const string assetPath = "Assets/Rally.inputactions", file = "Assets/Rally.cs";
if (!Application.isBatchMode || EditorApplication.isCompiling || Application.isPlaying)
    throw new InvalidOperationException("Run in a clean test project.");
var asset = AssetDatabase.LoadAssetAtPath<InputActionAsset>(assetPath);
if (!asset) throw new FileNotFoundException("Import " + assetPath + " first.");
var text = InputActionCodeGenerator.GenerateWrapperCode(asset, new InputActionCodeGenerator.Options
{
    sourceAssetPath = assetPath,
    className = "Rally"
});
if (File.Exists(file) && File.ReadAllText(file) != text) throw new InvalidOperationException("Existing file " + file);
if (!File.Exists(file)) File.WriteAllText(file, text);
return new { asset.name, characters = text.Length, maps = asset.actionMaps.Count };
