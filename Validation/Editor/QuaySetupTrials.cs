using System;
using System.IO;
using System.Text;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

var active=SceneManager.GetActiveScene();
if (Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab" || Application.isPlaying ||
    active.isDirty || string.IsNullOrEmpty(active.path) || SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean saved scene in a private SampleLab project.");

// Private fixtures. Refuse to overwrite a different user file.
const string root="Assets/PolySpecsDataTest/Resources/Quay";
void Include(string filename,byte[] content)
{
    Directory.CreateDirectory(root);
    var path=root+"/"+filename;
    if(File.Exists(path)){
        if(!File.ReadAllBytes(path).SequenceEqual(content))throw new IOException("Unexpected file at "+path);
    }else File.WriteAllBytes(path,content);
    AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
    if(!AssetDatabase.LoadAssetAtPath<TextAsset>(path))throw new InvalidOperationException("Missing asset "+path);
}
Include("North.txt",Encoding.UTF8.GetBytes("Quay · 東京 🌕\n"));
Include("Chart.bytes",new byte[]{255,254,87,0,101,0,115,0,116,0});
Include("Flags.bytes",new byte[]{0,255,254,3,127,64,222,173,190,239});
Include("Rates.json",Encoding.UTF8.GetBytes("{\"blue\":3}"));
return new {files=Resources.LoadAll<TextAsset>("Quay").Length,
    chart=Resources.Load<TextAsset>("Quay/Chart").text,
    north=Resources.Load<TextAsset>("Quay/North").text,
    flags=Resources.Load<TextAsset>("Quay/Flags").dataSize};
