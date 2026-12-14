using System.Collections;
using UnityEngine;

public sealed class QuayData : MonoBehaviour
{
    public TextAsset chart;
    public bool complete;
    public int checks, callbacks, late, removed, begin;
    public string failure;
    void Check(bool matches,string label)
    {
        checks++;
        if(!matches&&string.IsNullOrEmpty(failure))failure=label;
    }
    void Removed(AsyncOperation op){removed++;}
    void Arrived(AsyncOperation op)
    {
        callbacks++;
        Check(op.isDone&&op.progress==1&&Time.frameCount>begin,"completion timing");
        Check(((ResourceRequest)op).asset==chart,"callback identity");
    }
    void Late(AsyncOperation op){late++;}
    IEnumerator Start()
    {
        var a=Resources.Load<TextAsset>("Quay/North");
        Check(a!=null&&a.name=="North"&&a.text=="Quay · 東京 🌕\n","UTF-8 text");
        Check(a.dataSize==20&&a.bytes.Length==20,"UTF-8 size");
        Check(a.ToString()==a.text,"string conversion");
        Check(chart.text=="West"&&chart.dataSize==10,"UTF-16 BOM");
        var bytes=chart.bytes;
        Check(bytes[0]==255&&bytes[1]==254&&bytes[2]==87,"original bytes");
        bytes[2]=0;
        Check(chart.bytes[2]==87,"copy");
        var f=Resources.Load("Quay/Flags",typeof(TextAsset)) as TextAsset;
        Check(f.bytes[0]==0&&f.bytes[1]==255&&f.bytes[9]==239,"binary");
        var all=Resources.LoadAll("Quay",typeof(TextAsset));
        Check(all.Length==4,"folder");
        int found=0;
        foreach(var item in all)if(item==chart||item==f||item==a)found++;
        Check(found==3,"folder identity");
        all[0]=null;
        Check(Resources.LoadAll<TextAsset>("Quay")[0]!=null,"folder copy");
        var generated=new TextAsset(a.text);
        Check(generated.text==a.text&&generated.bytes[5]==194&&generated.dataSize==a.dataSize,"generated");
        var clone=Instantiate(chart);
        Check(clone!=chart&&clone.bytes[2]==87&&clone.text==chart.text,"clone");
        Destroy(clone);Destroy(generated);
        begin=Time.frameCount;
        var one=Resources.LoadAsync<TextAsset>("Quay/Chart");
        one.completed+=Arrived;
        one.completed+=Removed;
        one.completed-=Removed;
        one.priority=2;
        Check(one.priority==2&&callbacks==0,"priority");
        var two=Resources.LoadAsync("Quay/Rates",typeof(TextAsset));
        var three=Resources.LoadAsync("Quay/North");
        yield return one;
        yield return two;
        yield return three;
        if(callbacks==0)yield return null;
        Check(one.asset==chart&&one.progress==1&&one.isDone,"finish");
        Check(two.isDone&&((TextAsset)two.asset).text=="{\"blue\":3}","typed JSON");
        Check(three.asset==a,"untyped");
        Check(callbacks==1&&removed==0,"subscription");
        one.completed+=Late;
        Check(late==1,"late observer");
        yield return null;
        Check(clone==null,"destroyed clone");
        Check(generated==null,"destroyed new");
        complete=true;
    }
}
