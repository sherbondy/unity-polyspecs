using System;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;
public sealed class AlphabetTrial : MonoBehaviour {
    public float[] samples=new float[46000];
    public int checks, count;
    public bool complete;
    void Need(bool b){checks++;if(!b)throw new InvalidOperationException("Alphabet check "+checks);}
    void Take(int x)=>samples[count++]=x;
    void Take(bool x)=>Take(x?1:0);
    void Take(string text){Take(text.Length);foreach(char ch in text)Take((int)ch);}
    void Alphabet(CultureInfo c){
        var t=c.TextInfo;
        Take(t.CultureName);Take(t.ListSeparator);
        Take(t.LCID);Take(t.IsReadOnly);Take(t.IsRightToLeft);
        Take(t.ANSICodePage);Take(t.MacCodePage);Take(t.EBCDICCodePage);Take(t.OEMCodePage);
        var clone=(TextInfo)t.Clone();
        Need(!clone.IsReadOnly);
        var before=t.ListSeparator;
        clone.ListSeparator="||";
        Need(t.ListSeparator==before);
        var frozen=TextInfo.ReadOnly(clone);
        Need(frozen.ListSeparator=="||"&&frozen.IsReadOnly);
        try{frozen.ListSeparator="/";Need(false);}catch(InvalidOperationException){Take(77);}
        foreach(string s in new[]{"", "i İ ı I", "café déjà-Vu", "hELLo NASA abc123", "élève d'école O'NEIL","🚉 orbit. 2.0", "Ǆǆ Straße Μέντα 北京 あいう カタカナ"}){
            Take(t.ToLower(s));Take(t.ToUpper(s));Take(t.ToTitleCase(s));
            foreach(var ch in s){Take((int)t.ToLower(ch));Take((int)t.ToUpper(ch));}
        }
        var info=c.CompareInfo;
        Take(info.Name);
        Take(info.LCID);
        Need(info==c.CompareInfo);
        foreach(var flags in new[]{CompareOptions.None,CompareOptions.IgnoreCase, CompareOptions.IgnoreNonSpace, CompareOptions.IgnoreSymbols,CompareOptions.IgnoreKanaType|CompareOptions.IgnoreWidth,CompareOptions.Ordinal,CompareOptions.OrdinalIgnoreCase}){
            foreach(var token in new[]{"Café","かたか","ａ","$","i","京","É","ê",""}){
                string s="cafe CaFé ａ カタカ Iİı東京e\u0301!İi";
                Take(info.IndexOf(s,token,flags));Take(info.LastIndexOf(s,token,flags));
                Take(info.IndexOf(s,token,2,14,flags));Take(info.LastIndexOf(s,token,17,16,flags));
                Take(info.IsPrefix(s,token,flags));Take(info.IsSuffix(s,token,flags));
                Take(Math.Sign(info.Compare(s,0,4,token,0,token.Length,flags)));
                if(flags!=CompareOptions.Ordinal&&flags!=CompareOptions.OrdinalIgnoreCase){
                    var k=info.GetSortKey(token,flags);
                    Take(k.OriginalString);Take(k.KeyData.Length);
                    foreach(byte b in k.KeyData)Take((int)b);
                    Take(Math.Sign(SortKey.Compare(k,info.GetSortKey("Z",flags))));
                }
            }
        }
        foreach(string a in new[]{"camión","I","ä","abc","東京","42"}){
            foreach(var b in new[]{"camion","ı","Z","ABC","東京","12"}){
                Take(Math.Sign(info.Compare(a,b)));
                Take(Math.Sign(info.Compare(a,b,CompareOptions.IgnoreCase)));
                Take(Math.Sign(info.Compare(a,b,CompareOptions.IgnoreNonSpace)));
            }
        }
    }
    public void Run(){
        count=checks=0;complete=false;
        Alphabet(CultureInfo.InvariantCulture);
        foreach(var name in new[]{"en-US","tr-TR","fr-FR","ja-JP","ar-DZ","zh-CN"})Alphabet(CultureInfo.GetCultureInfo(name));
        complete=true;
    }
    int stage;
    void Start(){count=checks=stage=0;complete=false;}
    // Run the reference suites sequentially so their large input tables
    // never compete for the same frame's instruction budget.
    int elapsed;
    void Update(){
        if(++elapsed<2)return;
        if(complete)return;
        if(stage==0)Alphabet(CultureInfo.InvariantCulture);
        else Alphabet(CultureInfo.GetCultureInfo(new[]{"en-US","tr-TR","fr-FR","ja-JP","ar-DZ","zh-CN"}[stage-1]));
        complete=++stage==7;
    }
}
