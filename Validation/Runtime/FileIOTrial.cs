using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

public sealed class FileIOTrial:MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    void Need(bool yes,string label){if(!yes)throw new Exception(label);checks++;}
    void Take(float v){samples[count++]=v;}
    void Bytes(byte[] data){Take(data.Length);foreach(var b in data)Take(b);}
    static string Join(string[] lines)=>string.Join("/",lines);

    async Task Binary(string path){
        using(var io=File.Open(path,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
            Need(io.CanRead&&io.CanWrite&&io.CanSeek&&io.Name==path,"access");
            io.WriteByte(27);io.Seek(19,SeekOrigin.Begin);
            using(var w=new BinaryWriter(io,Encoding.UTF8,true)){w.Write("hello?");w.Write(65533);}
            long length=io.Length;
            Take(io.Position);Take(length);
            Need(length==30,"binary length");
            io.Position=2;
            var temp=new byte[24];int n=await io.ReadAsync(temp,1,23);
            Need(n==23&&temp[1]==0&&temp[19]=='h',"read async");
            Bytes(temp);
            bool busy=false;
            try{using var writing=File.OpenWrite(path);}catch(IOException){busy=true;}
            Need(busy,"exclusive");
            io.SetLength(24);io.SetLength(32);
            Need(io.Length==32,"length");
            io.Seek(-5,SeekOrigin.End);
            await io.WriteAsync(new byte[]{231,77,55},0,3);
            await io.FlushAsync();
        }
        Bytes(File.ReadAllBytes(path));
        using(var ro=File.OpenRead(path)){
            Need(!ro.CanWrite&&ro.Length==32,"open read");
            using(var other=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
                Need(other.ReadByte()==27,"shared read");
                ro.Position=27;
                Need(ro.ReadByte()==231&&other.Position==1,"independent offset");
            }
            using var dest=new MemoryStream();ro.Position=0;
            await ro.CopyToAsync(dest,7);
            Bytes(dest.ToArray());
        }
        using(var append=new FileStream(path,FileMode.Append,FileAccess.Write)){
            Need(append.Position==32,"end");
            append.WriteByte(119);
        }
        using(var update=new FileStream(path,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.Read,2048,true)){
            Take(update.IsAsync?1:0);
            update.Seek(-1,SeekOrigin.End);
            Need(update.ReadByte()==119,"appended");
            update.SetLength(3);
            Need(update.Position==3,"trim");
        }
        Bytes(await File.ReadAllBytesAsync(path));
        await File.WriteAllBytesAsync(path,new byte[]{57,125,222});
        Bytes(File.ReadAllBytes(path));
        using(var reset=File.Create(path)){
            Need(reset.Length==0&&reset.Position==0,"create");
        }
    }
    async Task TextData(string path){
        var lines=new[]{"one","二 → café","🪐\0moon",""};
        string joined=Join(lines);
        File.WriteAllLines(path,lines,Encoding.BigEndianUnicode);
        Bytes(File.ReadAllBytes(path));
        Need(Join(File.ReadAllLines(path))==joined,"BOM");
        using(var sr=File.OpenText(path)){
            Need(sr.Peek()=='o'&&sr.CurrentEncoding.CodePage==1201,"UTF16");
            Need(sr.ReadLine()=="one","line");
            Need(await sr.ReadLineAsync()==lines[1],"read line");
            Need(await sr.ReadToEndAsync()==lines[2]+"\n\n","read to end");
        }
        using(var write=File.CreateText(path)){
            write.NewLine="\r\n";write.AutoFlush=true;
            write.WriteLine("header");
            await write.WriteLineAsync("rain");
            await write.FlushAsync();
        }
        using(var w=File.AppendText(path))w.Write("tail");
        Bytes(File.ReadAllBytes(path));
        string read="";
        foreach(string item in File.ReadLines(path))read+=item;
        Need(read=="headerraintail","iterator");
        var pending=File.ReadAllTextAsync(path);
        Need(await pending=="header\r\nrain\r\ntail","async read");
        await File.WriteAllTextAsync(path,"😀A",Encoding.Unicode);
        await File.AppendAllTextAsync(path,"B界",Encoding.Unicode);
        Need(File.ReadAllText(path,Encoding.Unicode)=="😀AB界","append");
        Bytes(File.ReadAllBytes(path));
        File.WriteAllText(path,"alpha",Encoding.UTF8);
        File.AppendAllText(path,"\nzulu",Encoding.UTF8);
        File.AppendAllLines(path,new[]{"3","4"});
        Need(Join(await File.ReadAllLinesAsync(path))=="alpha/zulu3/4","lines");
        await File.WriteAllLinesAsync(path,lines);
        await File.AppendAllLinesAsync(path,new[]{"end"});
        Need(Join(File.ReadAllLines(path))==joined+"/end","async lines");
        Bytes(File.ReadAllBytes(path));
        bool stopped=false;
        try{await File.ReadAllBytesAsync(path,new CancellationToken(true));}
        catch(OperationCanceledException){stopped=true;}
        Need(stopped,"canceled");
        using var text=new StringWriter();text.Write("Fly");text.WriteLine(17);text.Write("ok");
        using var reader=new StringReader(text.ToString());
        Need(reader.ReadLine()=="Fly17"&&await reader.ReadToEndAsync()=="ok","memory text");
    }
    async void Start(){
        var path=Path.Combine(Application.temporaryCachePath,"io-"+Guid.NewGuid().ToString("N"));
        try{await Binary(path);await TextData(path);complete=true;}
        catch(Exception ex){failure=ex.GetType().Name+" "+ex.Message;}
        finally{if(File.Exists(path))File.Delete(path);}
    }
}
