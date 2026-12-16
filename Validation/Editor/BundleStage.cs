using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/SampleLab/Assets")||
    Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Use an idle SampleLab.");
var root=Path.GetFullPath("Builds");
var lab=File.ReadAllText("Builds/bundle-lab.txt").Trim();
if(!lab.StartsWith(root+"/BundleLab-",StringComparison.Ordinal)||Path.GetDirectoryName(lab)!=root)
    throw new Exception("Use the generated bundle inputs.");
const string folder="Assets/StreamingAssets/ArchiveCheck";
var stamp=Path.Combine(root,"staged-archive-check.txt");
if(Directory.Exists(folder)){
    if(!File.Exists(stamp)||File.ReadAllText(stamp)!=lab)
        throw new Exception("A different StreamingAssets folder already exists.");
    if(!AssetDatabase.DeleteAsset(folder))throw new Exception("Could not retire temporary StreamingAssets");
    File.Delete(stamp);
    return new{removed=true};
}
Directory.CreateDirectory(folder);
File.WriteAllText(stamp,lab);
foreach(var id in new[]{"chunk","raw","full","lean"}){
    var path=Path.Combine(lab,id);
    File.Copy(Path.Combine(path,"journey"),folder+"/"+id);
    if(id=="chunk")File.Copy(Path.Combine(path,id),folder+"/manifest");
}
File.Copy(Path.Combine(lab,"index.txt"),folder+"/index.txt");
AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
return new {staged=folder};
