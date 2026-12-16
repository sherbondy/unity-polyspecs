using System;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;
public sealed class WordTrial : MonoBehaviour {
    public float[] samples=new float[12288];
    public int checks,count,stage;
    public bool complete;
    void Take(int x){samples[count++]=x;checks++;}
    void Take(bool x)=>Take(x?1:0);
    void Take(string t){Take(t.Length);foreach(char a in t)Take((int)a);}
    void Test(int i){
        string pooled=new string(new[]{'p','o','o','l',(char)('A'+i)})+Guid.NewGuid().ToString("N");
        Take(string.IsInterned("Tokyo")!=null);
        Take(string.IsInterned(pooled)==null);
        Take(string.Intern(pooled)==pooled);
        Take(string.IsInterned(pooled)!=null);
        if(i==0){
            // These IDs occur only as call operands. Neither locale name
            // appears in this program's string table.
            var first=CultureInfo.GetCultureInfo(1040);
            var second=new CultureInfo(1046,false);
            Take(first.Name);Take(first.Parent.Name);Take(first.LCID);Take(first.IsReadOnly);
            Take(second.Name);Take(second.Parent.Name);Take(second.LCID);Take(second.IsReadOnly);
            Take("Variação".ToUpper(second));Take("MILANO".ToLower(first));
        }
        var c=CultureInfo.GetCultureInfo(new[]{"tr-TR","en-US","fr-FR","ja-JP","ar-DZ","zh-CN",""}[i]);
        string s="cafe CaFé ａ カタカ Iİı東京e\u0301!İi";
        Take(s.ToUpper(c));Take(s.ToLower(c));Take(s.ToUpperInvariant());Take(s.ToLowerInvariant());
        Take(s.ToUpper());Take(s.ToLower());
        foreach(string t in new[]{"i","ı","İ","I","カタ","ａ","café","e\u0301","E","é","$",""}){
            Take(string.Compare(t,"I",true,c));
            Take(string.Compare(t,"I",c,CompareOptions.IgnoreNonSpace));
            Take(string.Compare(t,0,"I",0,3,true,c));
            Take(t.CompareTo("I"));
            Take(s.StartsWith(t,true,c));Take(s.EndsWith(t,false,c));
            var k=(StringComparison)(i%6);
            Take(s.StartsWith(t,k));Take(s.EndsWith(t,k));
            Take(string.Equals("i",t,k));Take("I".Equals(t,k));
            Take(string.Compare("I",t,k));
            Take(string.Compare("i",0,t,0,2,k));
            Take(string.CompareOrdinal("I",t));
            Take(s.IndexOf(t));Take(s.LastIndexOf(t));
            Take(s.IndexOf(t,k));Take(s.LastIndexOf(t,k));
            Take(s.IndexOf(t,0,12,k));Take(s.LastIndexOf(t,13,10,k));
            Take(s.Contains(t,k));
            if(t.Length>0){
                Take(s.IndexOf(t[0],k));Take(s.Contains(t[0],k));
                try{Take(s.Replace(t,"*",k));}catch(NotImplementedException){Take(-543);}
                try{Take(s.Replace(t,"*",true,c));}catch(NotImplementedException){Take(-543);}
            }
            Take(t.GetHashCode(k)=="I".GetHashCode(k));
        }
    }
    public void Run(){
        count=checks=0;
        for(int i=0;i<7;i++)Test(i);
        complete=true;
    }
    // Run the reference suites sequentially so their large input tables
    // never compete for the same frame's instruction budget.
    int elapsed;
    void Update(){
        if(++elapsed<11)return;
        if(!complete){Test(stage++);complete=stage==7;}
    }
}
