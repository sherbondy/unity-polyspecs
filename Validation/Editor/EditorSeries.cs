using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

var here=Path.GetDirectoryName(Application.dataPath).Replace('\\','/');
if(!Application.isBatchMode || Application.isPlaying ||
   !here.EndsWith("/.work/Unity67/Mechanisms",StringComparison.Ordinal) ||
   Application.unityVersion!="6000.7.1f1" || SceneManager.sceneCount!=1 || SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Use a clean private physics project.");
var lab=Path.GetFullPath("Builds");
var dir=File.ReadAllText("Builds/latest-trials.txt").Trim();
if(Path.GetDirectoryName(dir)!=lab||!Path.GetFileName(dir).StartsWith("Trials-",StringComparison.Ordinal))
    throw new InvalidOperationException("Use the existing comparison directory.");
var sets=JArray.Parse(File.ReadAllText(Path.Combine(dir,"trials.json")));
var all=Directory.GetFiles("Assets/Bench/Scenes","*.unity",SearchOption.AllDirectories)
    .ToDictionary(f=>Path.GetFileNameWithoutExtension(f),StringComparer.Ordinal);
var names=sets.Where(row=>(string)row["status"]=="compared").Select(row=>(string)row["name"]).OrderBy(name=>name,StringComparer.Ordinal).ToArray();
if(names.Length!=54||names.Distinct().Count()!=54||all.Count!=94)throw new InvalidDataException("Scene inventory changed.");
var folder="Builds/SceneSeries-"+Guid.NewGuid().ToString("N");
Directory.CreateDirectory(folder);
var paths=names.Select(n=>all[n]).ToArray();
var build=new AssetBundleBuild{assetBundleName="localphysics",assetNames=paths};
var manifest=BuildPipeline.BuildAssetBundles(folder,new[]{build},
    BuildAssetBundleOptions.UncompressedAssetBundle|BuildAssetBundleOptions.ForceRebuildAssetBundle,
    BuildTarget.StandaloneOSX);
if(manifest==null||manifest.GetAllAssetBundles().Length!=1)throw new IOException("AssetBundle build failed");
var bytes=new FileInfo(folder+"/localphysics").Length;
File.WriteAllLines(folder+"/paths.txt",paths);
File.WriteAllText("Builds/latest-physics-series.txt",folder);
return new{folder,bytes,paths=paths.Length};
