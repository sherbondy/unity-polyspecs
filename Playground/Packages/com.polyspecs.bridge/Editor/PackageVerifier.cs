using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Only inspect bytes. Never extract an archive path or execute package contents.
    internal static class PackageVerifier
    {
        static byte[] Read(ZipArchive archive,string name,int limit)
        {
            var entry=archive.Entries.SingleOrDefault(e=>e.FullName==name);
            if(entry==null||entry.Length<1||entry.Length>limit)throw new InvalidDataException("Missing or oversized "+name);
            using var input=entry.Open();
            var bytes=new byte[(int)entry.Length];
            int offset=0;
            while(offset<bytes.Length)
            {
                int got=input.Read(bytes,offset,bytes.Length-offset);
                if(got==0)throw new InvalidDataException("Incomplete "+name);
                offset+=got;
            }
            if(input.ReadByte()!=-1)throw new InvalidDataException("Unexpected bytes in "+name);
            return bytes;
        }
        static JObject Json(byte[] bytes)=>JObject.Parse(new UTF8Encoding(false,true).GetString(bytes),
            new JsonLoadSettings{DuplicatePropertyNameHandling=DuplicatePropertyNameHandling.Error});
        static string Digest(byte[] bytes)
        {
            using var digest=SHA512.Create();
            return BitConverter.ToString(digest.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
        }
        static string Signature(byte[] manifest,byte[] pkg,JObject envelope)
        {
            var start=new ProcessStartInfo(Format.Node) {UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true};
            start.Arguments="\""+Path.Combine(PackageRoot,"Tools~","verify.cjs")+"\"";
            using var verifier=Process.Start(start)??throw new IOException("Install Node 20+ or set POLYSPECS_NODE to verify signatures.");
            var result=verifier.StandardOutput.ReadToEndAsync();
            var error=verifier.StandardError.ReadToEndAsync();
            var input=JsonConvert.SerializeObject(new{envelope,manifest=Digest(manifest),payload=Digest(pkg)});
            // Use an explicit no-BOM encoding, including on Windows.
            var bytes=Encoding.UTF8.GetBytes(input);
            verifier.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
            verifier.StandardInput.BaseStream.Close();
            if(!verifier.WaitForExit(10000)){verifier.Kill();throw new TimeoutException("SPK signature check timed out.");}
            if(verifier.ExitCode!=0||!Regex.IsMatch(result.Result,@"\A[a-f0-9]{64}\z"))
                throw new InvalidDataException("SPK signing key, signature or digest mismatch. Use the original Lens Studio output.");
            return result.Result;
        }
        public static void Verify(string file,BuildOptions options,BuildReport report,bool? needsNavigation=null,bool? needsFont=null,bool? needsCompute=null,bool? needsPlugins=null,bool? needsArchive=null,bool? needsCloth=null,bool? needsSound=null,bool? needsPlanar=null,bool? needsImages=null,bool? needsCore2D=null)
        {
            using var input=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read);
            report.packageBytes=input.Length;
            if(input.Length>options.Budget||input.Length==0)
            {
                report.Error("PS305","SPK","Package contains "+input.Length+" bytes. Required range is 1–"+options.Budget+". Reduce texture size, remove unused geometry or trim audio.");
                return;
            }
            using var outer=new ZipArchive(input,ZipArchiveMode.Read,true);
            if(outer.Entries.Count!=3)throw new InvalidDataException("Unexpected SPK v2 contents.");
            var manifest=Read(outer,"manifest.json",65536);
            var pkg=Read(outer,"pkg.zip",(int)BuildOptions.MaximumBytes);
            report.payloadBytes=pkg.Length;
            var json=Json(manifest);
            if((string)json["pkg_id"]!=options.packageId||(string)json["pkg_build_version"]!=options.version||
               (string)json["type"]!="lens"||(string)json["format_version"]!="2.0")
                throw new InvalidDataException("SPK identity, version, format or type differs from the requested build.");
            report.debug=(bool?)json["debug"]??false;
            var envelope=Json(Read(outer,"signedPackage.json",65536));
            report.signingKeySha256=Signature(manifest,pkg,envelope);
            report.signatureVerified=true;
            using var body=new MemoryStream(pkg,false);
            using var inner=new ZipArchive(body,ZipArchiveMode.Read);
            if(!inner.Entries.Any(e=>e.FullName=="pkg.lns"&&e.Length>0))
                throw new InvalidDataException("Missing Lens payload.");
            var native=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecs.so");
            var nav=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecsnav.so");
            var face=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecstext.so");
            var compute=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecscompute.so");
            var sound=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecssound.so");
            var planar=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecsplanar.so");
            report.nativePlanar=planar!=null;
            var lowLevel=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecscore2d.so");
            report.nativePhysicsCore2D=lowLevel!=null;
            var cloth=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecscloth.so");
            var images=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecsimages.so");
            var archive=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecsarchive.so");
            var plugins=inner.Entries.SingleOrDefault(e=>e.FullName=="lib/libpolyspecsplugins.so");
            var count=(options.native?2:1)+(sound!=null?1:0)+(lowLevel!=null?1:0)+(planar!=null?1:0)+(cloth!=null?1:0)+(archive!=null?1:0)+(images!=null?1:0)+(plugins!=null?1:0)+(compute!=null?1:0)+(nav!=null?1:0)+(face!=null?1:0);
            if((native!=null)!=options.native||inner.Entries.Count!=count||(sound!=null||lowLevel!=null||planar!=null||cloth!=null||nav!=null||face!=null||compute!=null||plugins!=null||archive!=null||images!=null)&&!options.native||
                needsCore2D.HasValue&&needsCore2D.Value!=(lowLevel!=null)||
                needsPlanar.HasValue&&needsPlanar.Value!=(planar!=null)||
                needsImages.HasValue&&needsImages.Value!=(images!=null)||
                needsSound.HasValue&&needsSound.Value!=(sound!=null)||
                needsCloth.HasValue&&needsCloth.Value!=(cloth!=null)||
                needsArchive.HasValue&&needsArchive.Value!=(archive!=null)||
                needsPlugins.HasValue&&needsPlugins.Value!=(plugins!=null)||
                needsCompute.HasValue&&needsCompute.Value!=(compute!=null)||
                needsFont.HasValue&&needsFont.Value!=(face!=null)||
                needsNavigation.HasValue&&needsNavigation.Value!=(nav!=null))
                throw new InvalidDataException("Unexpected native module layout. Check the native, audio, planar, Physics Core 2D, cloth, images, archive, plugin, compute, font and navigation settings.");
            foreach(var module in new[]{native,nav,face,compute,plugins,archive,cloth,sound,planar,lowLevel,images})
            {
                if(module==null)continue;
                var bytes=Read(inner,module.FullName,(int)BuildOptions.MaximumBytes);
                if(bytes.Length<64||bytes[0]!=127||bytes[1]!=69||bytes[2]!=76||bytes[3]!=70||
                   bytes[4]!=2||bytes[5]!=1||bytes[16]!=3||bytes[18]!=183||bytes[19]!=0)
                    throw new InvalidDataException("Expected an ARM64 ELF shared library in the device payload.");
                if(module==plugins){
                    string digest=Hash(bytes);
                    if(!string.IsNullOrEmpty(report.pluginSha256)&&report.pluginSha256!=digest)
                        throw new InvalidDataException("Packaged plugin code differs from the NDK build.");
                    report.pluginSha256=digest;
                }
                report.nativeBytes+=bytes.Length;
            }
            input.Position=0;
            using var sha=SHA256.Create();
            report.sha256=BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
            report.accepted=!report.Failed;
        }
    }
}
