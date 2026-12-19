using UnityEditor.PackageManager.UI;
using UnityEditor.PackageManager;
using UnityEngine;
using System;
using System.Linq;
using System.IO;

if(!Application.isBatchMode||Application.isPlaying)
    throw new InvalidOperationException("Use a closed, private sample project in batch mode");
var pkg=PackageInfo.GetAllRegisteredPackages().Single(p=>p.name=="com.unity.inputsystem");
var sample=Sample.FindByPackage(pkg.name,pkg.version).Single(s=>s.displayName=="IME Input");
var source=Path.Combine(pkg.resolvedPath,"Samples~/IMEInput");
var imported=sample.isImported;
if(!imported){
    if(Directory.Exists(sample.importPath))throw new IOException("Check the existing sample import");
    if(!sample.Import(Sample.ImportOptions.HideImportWindow))throw new IOException("Could not import IME Input");
}
// The sample's Canvas also contains the RebindSaveLoad behaviour
// and the input action asset supplied in Rebinding UI.
var dependency=Sample.FindByPackage(pkg.name,pkg.version).Single(s=>s.displayName=="Rebinding UI");
if(!dependency.isImported){
    if(Directory.Exists(dependency.importPath))throw new IOException("Check the existing Rebinding UI import");
    if(!dependency.Import(Sample.ImportOptions.HideImportWindow))throw new IOException("Could not import Rebinding UI");
}
foreach(var asset in new[]{"RebindSaveLoad.cs","RebindUISampleActions.inputactions"}){
    if(!File.ReadAllBytes(Path.Combine(pkg.resolvedPath,"Samples~/RebindingUI",asset))
        .SequenceEqual(File.ReadAllBytes(Path.Combine(dependency.importPath,asset))))
        throw new IOException("The imported asset differs from Unity's package");
}
var files=new[]{"IMEInputScene.unity","IMEInputHandler.cs"};
foreach(var file in files){
    if(!File.ReadAllBytes(Path.Combine(source,file)).SequenceEqual(File.ReadAllBytes(Path.Combine(sample.importPath,file))))
        throw new IOException("The imported asset differs from Unity's package");
}
return new {pkg.version,imported,sample.importPath,files=files.Length};
