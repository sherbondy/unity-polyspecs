#if UNITY_EDITOR
using System;
using System.IO;
using System.Text.RegularExpressions;
using UnityEngine;

namespace PolySpecs.Measurements
{
    // The menu creates a new course on each invocation. Save the identities
    // of the scene, its export and the measurement together in SampleLab.
    internal sealed class CourseCapture
    {
        [Serializable] sealed class Source
        {
            public string courseSha256,packageSha256,captureSha256;
        }
        readonly Source input;
        public readonly string scene;

        static string Fingerprint(string path)
        {
            using(var file=File.OpenRead(path))
            using(var digest=System.Security.Cryptography.SHA256.Create())
                return BitConverter.ToString(digest.ComputeHash(file)).Replace("-","").ToLowerInvariant();
        }

        public CourseCapture(string id,string name)
        {
            string parent="Assets/PolySpecs Arcade/"+name;
            if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"){
                scene=parent+"/"+name+".unity";
                return;
            }
            scene=File.ReadAllText("Builds/latest-"+id+"-scene.txt").Trim();
            if(!Regex.IsMatch(scene,"^"+Regex.Escape(parent)+@"(?: [0-9]+)?/"+Regex.Escape(name)+@"\.unity$")||!File.Exists(scene))
                throw new InvalidDataException("Run ConsumerTrials in the private sample lab first.");
            var root=Path.GetFullPath(File.ReadAllText("Builds/latest-consumer.txt").Trim());
            var key=Path.GetFileName(root);
            if(Path.GetDirectoryName(root)!=Path.GetFullPath("Builds")||
               !key.StartsWith("Consumer-",StringComparison.Ordinal)||!Guid.TryParseExact(key.Substring(9),"N",out _))
                throw new InvalidDataException("Expected a local ConsumerTrials export.");
            var package=Path.Combine(root,"kit-"+id,"PolySpecs.spk");
            if(!File.Exists(package)||File.GetLastWriteTimeUtc(scene)>File.GetLastWriteTimeUtc(package))
                throw new InvalidDataException("The course changed after export. Run ConsumerTrials again.");
            input=new Source{courseSha256=Fingerprint(scene),packageSha256=Fingerprint(package)};
        }

        public void Write(string file,object capture)
        {
            var dir=Path.GetFullPath("Builds/Captures");
            Directory.CreateDirectory(dir);
            var path=Path.Combine(dir,file);
            if(input!=null&&input.courseSha256!=Fingerprint(scene))
                throw new InvalidDataException("The course changed during the capture.");
            File.WriteAllText(path,JsonUtility.ToJson(capture));
            if(input==null)return;
            input.captureSha256=Fingerprint(path);
            File.WriteAllText(path+".source",JsonUtility.ToJson(input));
        }
    }
}
#endif
