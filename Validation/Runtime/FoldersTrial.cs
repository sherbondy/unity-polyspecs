using System;
using System.IO;
using System.Text;
using System.Collections;
using System.Linq;
using UnityEngine;

public sealed class FoldersTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[4096];
    public bool complete;
    public string failure;
    void Need(bool ok,string name){if(!ok)throw new Exception(name);checks++;}
    void Take(float x){samples[count++]=x;}
    void Name(string s){Take(s==null?-1:s.Length);if(s!=null)foreach(char c in s)Take(c);}
    void Paths(){
        Take(Path.DirectorySeparatorChar);Take(Path.AltDirectorySeparatorChar);Take(Path.VolumeSeparatorChar);Take(Path.PathSeparator);
        foreach(char c in Path.GetInvalidFileNameChars())Take(c);
        foreach(char c in Path.GetInvalidPathChars())Take(c);
        foreach(string s in new[]{"north","north/","sky/stars.json","sky/.bin","path/a.b.c","../bank/a.","/","/sky/./cloud/../c","/a//b///c"}){
            Name(Path.GetDirectoryName(s));Name(Path.GetFileName(s));Name(Path.GetFileNameWithoutExtension(s));Name(Path.GetExtension(s));
            Name(Path.GetPathRoot(s));Name(Path.ChangeExtension(s,"dat"));Name(Path.ChangeExtension(s,null));
            Take(Path.IsPathRooted(s)?1:0);Take(Path.HasExtension(s)?1:0);Take(Path.IsPathFullyQualified(s)?1:0);
            Name(Path.GetDirectoryName(s.AsSpan()).ToString());Name(Path.GetExtension(s.AsSpan()).ToString());
            Name(Path.GetFileName(s.AsSpan()).ToString());Name(Path.GetFileNameWithoutExtension(s.AsSpan()).ToString());
            Name(Path.GetPathRoot(s.AsSpan()).ToString());Take(Path.HasExtension(s.AsSpan())?1:0);
            Take(Path.IsPathFullyQualified(s.AsSpan())?1:0);Take(Path.IsPathRooted(s.AsSpan())?1:0);
        }
        Name(Path.Combine("a","b"));Name(Path.Combine("a","b","/r"));Name(Path.Combine("a","b","c","s.txt"));
        Name(Path.Combine(new[]{"a","/b","/c","d"}));
        Name(Path.GetFullPath("../a/b/../x","/north/place"));
        Name(Path.GetRelativePath("/north/place","/north/sky/stars/"));
        Name(Path.GetFullPath("/city/river/./town/../"));
        Name(Path.Join("a".AsSpan(),"/b".AsSpan()));
        Name(Path.Join("a".AsSpan(),"b".AsSpan(),"c".AsSpan()));
        var dest=new char[32];
        Need(Path.TryJoin("a".AsSpan(),"b".AsSpan(),dest.AsSpan(),out int n)&&n==3,"join 2");
        Need(Path.TryJoin("a".AsSpan(),"b".AsSpan(),"c".AsSpan(),dest.AsSpan(),out n)&&n==5,"join 3");
        Name(new string(dest,0,n));
        var random=Path.GetRandomFileName();
        Need(random.Length==12&&random[8]=='.'&&random!=Path.GetRandomFileName(),"random name");
        var temp=Path.GetTempFileName();
        Need(File.Exists(temp)&&temp.StartsWith(Path.GetTempPath()),"temp file");
        File.Delete(temp);
    }
    void Run(){
        Paths();
        var root=Path.Combine(Application.temporaryCachePath,"PolySpecs-"+Guid.NewGuid().ToString("N"));
        Need(!Directory.Exists(root),"private path");
        var work=Directory.CreateDirectory(root);
        try{
            var shelf=work.CreateSubdirectory("north/day");
            var aux=new DirectoryInfo(Path.Combine(root,"south"));
            aux.Create();
            Need(work.Exists&&aux.Exists&&shelf.Exists&&shelf.Parent.Name=="north","nested");
            Need(Directory.GetParent(shelf.FullName).FullName==shelf.Parent.FullName,"parent");
            Need(work.Root.FullName==Directory.GetDirectoryRoot(root),"root");
            var path=Path.Combine(shelf.FullName,"readme.txt");
            var file=new FileInfo(path);
            Need(!file.Exists&&file.DirectoryName==shelf.FullName&&file.Directory.FullName==shelf.FullName,"info");
            using(var dest=file.CreateText())dest.Write("Sun 🌱");
            using(var extra=file.AppendText())extra.Write(" / Moon");
            file.Refresh();
            Need(file.Exists&&file.Name=="readme.txt"&&file.Extension==".txt"&&file.FullName==path,"file");
            using(var text=file.OpenText())Need(text.ReadToEnd()=="Sun 🌱 / Moon","reader");
            Take(file.Length);
            using(var stream=file.OpenRead())Take(stream.ReadByte());
            using(var stream=file.OpenWrite())stream.WriteByte(65);
            using(var stream=file.Open(FileMode.Open))Take(stream.ReadByte());
            using(var stream=file.Open(FileMode.Open,FileAccess.Read))Take(stream.Length);
            using(var stream=file.Open(FileMode.Open,FileAccess.Read,FileShare.Read))Take(stream.Length);
            var copy=file.CopyTo(Path.Combine(root,"data.bin"));
            var backup=Path.Combine(root,"backup.dat");
            var spare=copy.CopyTo(backup,true);
            using(var stream=spare.Create())stream.WriteByte(13);
            var copyName=copy.FullName;
            copy.MoveTo(Path.Combine(root,"art.txt"));copy.Refresh();
            Need(!File.Exists(copyName)&&copy.Exists,"rename");
            var stamp=new DateTime(2024,11,6,12,34,56,DateTimeKind.Utc);
            file.LastWriteTimeUtc=stamp;file.Refresh();
            Need(file.LastWriteTimeUtc==stamp,"write clock");
            File.SetLastAccessTimeUtc(file.FullName,stamp);
            Need(File.GetLastAccessTimeUtc(file.FullName)==stamp,"read clock");
            file.IsReadOnly=true;file.Refresh();
            Need((file.Attributes&FileAttributes.ReadOnly)!=0&&file.IsReadOnly,"attributes");
            File.SetAttributes(file.FullName,FileAttributes.Normal);
            file.Refresh();Need(!file.IsReadOnly,"writable");
            var opts=new EnumerationOptions{RecurseSubdirectories=true,MatchCasing=MatchCasing.CaseInsensitive};
            Need(Directory.GetFiles(root,"*.TXT",opts).Length==2,"glob");
            Need(Directory.EnumerateDirectories(root).Count()==2,"dirs");
            Need(Directory.GetDirectories(root,"*",SearchOption.AllDirectories).Length==3,"recursive dirs");
            Need(Directory.EnumerateFiles(root,"*.txt",SearchOption.AllDirectories).Count()==2,"enumerate");
            Need(Directory.GetFileSystemEntries(root,"*").Length==4,"root entries");
            Need(Directory.EnumerateFileSystemEntries(root,"*",opts).Count()==6,"entries");
            Need(work.GetFileSystemInfos().Length==4&&work.GetDirectories().Length==2,"info arrays");
            Need(work.GetFiles("*.txt",SearchOption.AllDirectories).Length==2&&work.GetFiles().Length==2,"files");
            Need(work.EnumerateDirectories("*",opts).Count()==3&&work.EnumerateFiles().Count()==2,"enumerators");
            foreach(var item in work.EnumerateFileSystemInfos("*.txt",SearchOption.AllDirectories).OrderBy(x=>x.Name)){
                Name(item.Name);Name(item.Extension);Take(item.Exists?1:0);
            }
            var shifted=Path.Combine(root,"east");
            shelf.Parent.MoveTo(shifted);
            var relocated=Path.Combine(shifted,"day","readme.txt");
            Need(File.Exists(relocated)&&!File.Exists(path),"move directory");
            var target=Path.Combine(root,"record.dat");
            File.WriteAllText(target,"Previous");
            var old=Path.Combine(root,"old");
            File.Replace(copy.FullName,target,old);
            Need(File.ReadAllText(target)=="Aun 🌱 / Moon"&&File.ReadAllText(old)=="Previous","replace");
            var newFile=spare.Replace(target,old,true);
            Need(newFile.Length==1&&File.ReadAllText(old)=="Aun 🌱 / Moon","replace info");
            newFile.Delete();aux.Delete();
            bool nested=false;
            try{Directory.Delete(shifted);}catch(IOException){nested=true;}
            Need(nested,"nonempty");
            Directory.Move(shifted,Path.Combine(root,"moved"));
            Need(Directory.Exists(Path.Combine(root,"moved","day")),"moved");
            Need(Directory.GetCurrentDirectory()==Environment.CurrentDirectory,"cwd");
        }finally{
            if(Directory.Exists(root))Directory.Delete(root,true);
        }
        Need(!Directory.Exists(root),"retired");
    }
    void Start(){try{Run();complete=true;}catch(Exception e){failure=e.Message;}}
}
