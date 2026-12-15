// Run via the Unity CLI in a new local project named CompatLab. Import one
// dependency at a time. The selected file is a local .unitypackage owned by
// the developer. Leave its contents in the private project.
using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEngine;
using UnityEditor;

if (Application.isPlaying || !Application.isBatchMode || new DirectoryInfo(Application.dataPath).Parent.Name != "CompatLab" ||
    UnityEngine.SceneManagement.SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Use a fresh, saved CompatLab project in batch mode.");
string input = File.ReadAllText("Inputs/dependency.txt").Trim();
string dependency = input == "TMP" ? Path.Combine(UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(TMPro.TMP_Text).Assembly).resolvedPath,
    "Package Resources", "TMP Essential Resources.unitypackage") : Path.GetFullPath(input);
string directory = Path.GetFileName(dependency) switch {
    "TMP Essential Resources.unitypackage" => "TextMesh Pro",
    "Final IK.unitypackage" => "Plugins/RootMotion",
    "DOTween HOTween v2.unitypackage" => "Plugins/Demigiant",
    "Damage Numbers Pro.unitypackage" => "DamageNumbersPro",
    _ => throw new InvalidOperationException("Unrecognized dependency")
};
if (!File.Exists(dependency)) throw new FileNotFoundException(Path.GetFileName(dependency));
if (Directory.Exists(Path.Combine(Application.dataPath, directory)))
    throw new InvalidOperationException("Import requires an empty destination.");
string sha;
using (var hash = SHA256.Create())
using (var file = File.OpenRead(dependency))
    sha = BitConverter.ToString(hash.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
AssetDatabase.ImportPackage(dependency, false);
return new {package = Path.GetFileName(dependency),sha,directory};
