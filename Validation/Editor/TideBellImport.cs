using UnityEditor.PackageManager.UI;
using UnityEditor.PackageManager;
using UnityEngine;
using System;
using System.Linq;

if(!Application.isBatchMode||Application.isPlaying)
    throw new InvalidOperationException("Use a private Unity batch session");
var package=PackageInfo.GetAllRegisteredPackages().Single(p=>p.name=="com.polyspecs.samples");
if(package.source!=PackageSource.LocalTarball&&package.source!=PackageSource.Embedded)
    throw new InvalidOperationException("Install the local Arcade tarball or embed all three packages");
var sample=Sample.FindByPackage(package.name,package.version).Single(x=>x.displayName=="Tide Bell");
if(sample.isImported)throw new InvalidOperationException("Leave the current import intact");
var result=sample.Import(Sample.ImportOptions.HideImportWindow);
return new {result,package.version,source=package.source.ToString(),sample.displayName,sample.importPath};
