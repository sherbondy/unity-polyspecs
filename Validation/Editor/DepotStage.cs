using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/SampleLab/Assets")||
    Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Use an idle SampleLab.");
var root=Path.GetFullPath("Builds");
var lab=File.ReadAllText("Builds/depot-inputs.txt").Trim();
if(!lab.StartsWith(root+"/Depot-",StringComparison.Ordinal)||Path.GetDirectoryName(lab)!=root)
    throw new Exception("Use the generated depot inputs.");
const string folder="Assets/StreamingAssets/Depot";
var stamp=Path.Combine(root,"staged-depot.txt");
if(Directory.Exists(folder)){
    if(!File.Exists(stamp)||File.ReadAllText(stamp)!=lab)
        throw new Exception("A different StreamingAssets folder already exists.");
    if(!AssetDatabase.DeleteAsset(folder))throw new Exception("Could not retire temporary StreamingAssets");
    File.Delete(stamp);
    return new{removed=true};
}
Directory.CreateDirectory(folder);
File.WriteAllText(stamp,lab);
foreach(var id in new[]{"art","station","routes"})
    File.Copy(Path.Combine(lab,id),folder+"/"+id);
File.Copy(Path.Combine(lab,Path.GetFileName(lab)),folder+"/manifest");
AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
return new {staged=folder};
