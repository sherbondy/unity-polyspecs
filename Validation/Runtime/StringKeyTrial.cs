using System;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;

public sealed class StringKeyTrial : MonoBehaviour
{
    public float[] samples=new float[8192];
    public int checks,count,stage;
    public bool complete;
    void Take(int x){samples[count++]=x;checks++;}
    void Take(bool x)=>Take(x?1:0);
    void Verify(StringComparer c){
        string[] words={"i","I","ı","İ","e","É","E\u0301","A","a","$","café","cafe","カ","か","ａ"};
        var set=new HashSet<string>(c);
        var names=new Dictionary<string,int>(c);
        for(int i=0;i<words.Length;i++){
            string x=words[i];
            string y=words[(i+1)%words.Length];
            Take(c.Equals(x,y));
            Take(Math.Sign(c.Compare(x,y)));
            Take(c.GetHashCode(x)==c.GetHashCode(y));
            Take(set.Add(x));names[x]=i;
        }
        foreach(string s in words)Take(names[s]);
        Take(set.Count);Take(names.Count);
        Take(c.Compare(null,"test"));Take(c.Equals(null,null));
        Array.Sort(words,c);
        foreach(string s in words){Take(s[0]);Take(s.Length);}
    }
    void Test(int i){
        if(i<6){Verify(StringComparer.FromComparison((StringComparison)i));return;}
        if(i==6){
            Take(object.ReferenceEquals(StringComparer.InvariantCulture,StringComparer.InvariantCulture));
            Take(object.ReferenceEquals(StringComparer.InvariantCultureIgnoreCase,StringComparer.FromComparison(StringComparison.InvariantCultureIgnoreCase)));
            Verify(StringComparer.CurrentCulture);
            return;
        }
        var culture=CultureInfo.GetCultureInfo(new[]{"tr-TR","en-US","fr-FR","ja-JP","ar-DZ","zh-CN"}[(i-7)/3]);
        if(i%3==1)Verify(StringComparer.Create(culture,true));
        if(i%3==2)Verify(StringComparer.Create(culture,false));
        if(i%3==0)Verify(StringComparer.Create(culture,CompareOptions.IgnoreCase|CompareOptions.IgnoreNonSpace|CompareOptions.IgnoreKanaType|CompareOptions.IgnoreWidth));
    }
    public void Run(){
        count=checks=0;
        for(int i=0;i<25;i++)Test(i);
        complete=true;
    }
    // Run the reference suites sequentially so their large input tables
    // never compete for the same frame's instruction budget.
    int elapsed;
    void Update(){
        if(++elapsed<20)return;
        if(!complete){Test(stage++);complete=stage==25;}
    }
}
