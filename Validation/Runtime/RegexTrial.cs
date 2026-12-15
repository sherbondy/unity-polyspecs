using System;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;
using System.Text.RegularExpressions;

public sealed class RegexTrial : MonoBehaviour
{
    public int checks;
    public string failure;
    public bool complete;
    void Check(bool valid,string message)
    {
        ++checks;
        if(!valid&&string.IsNullOrEmpty(failure))failure=checks+" "+message;
    }
    void Start()
    {
        var token=new Regex(@"(?<kind>item)-(\d+)(?<suffix>[a-z]*)",RegexOptions.IgnoreCase);
        var hit=token.Match("9 ITEM-42ok item-7");
        Check(hit.Success&&hit.Index==2&&hit.Length==9&&hit.Value=="ITEM-42ok","first match");
        Check(hit.Groups.Count==4&&hit.Groups[1].Value=="42","unnamed first");
        Check(hit.Groups["kind"].Name=="kind"&&hit.Groups["kind"].Value=="ITEM","named group");
        Check(!hit.Groups["missing"].Success,"undefined");
        Check(token.GroupNumberFromName("suffix")==3&&token.GroupNameFromNumber(1)=="1","indices");
        Check(token.GetGroupNames()[2]=="kind"&&token.GetGroupNumbers()[2]==2,"tables");
        Check(hit.Result("$1|${kind}|$$|$&")=="42|ITEM|$|ITEM-42ok","expansion");
        var later=hit.NextMatch();
        Check(later.Success&&later.Index==12&&later.Groups["suffix"].Length==0,"next match");
        Check(!later.NextMatch().Success&&!Match.Empty.Success,"empty");
        Check(Regex.IsMatch("cat cat",@"\b(\w+)\s+\1\b"),"numeric backref");
        Check(Regex.IsMatch("abAB",@"^(?<name>[a-z]+)\k<name>$",RegexOptions.IgnoreCase),"named backref");
        Check(!Regex.IsMatch("aaab",@"^(?>a+)ab$"),"atomic group");
        Check(Regex.IsMatch("aaab",@"^a+ab$"),"greedy fallback");
        Check(Regex.Match("aabbbc",@"a+?b+?").Value=="aab","lazy");
        Check(Regex.IsMatch("abababb",@"^(ab){2,3}b?$"),"bounded");
        Check(Regex.IsMatch("aaba",@"(?x) ^ (?:a|ab)+ $ # trailing comment"),"alternative retry");
        Check(Regex.Match("test $42? end",@"(?<=\$)\d+(?=\?)").Value=="42","lookaround");
        Check(Regex.Matches("x34 y45 z67",@"(?<!x)\b\d+").Count==0,"boundary");
        Check(Regex.IsMatch("1 top",@"^\d+(?!s)"),"negative assertion");
        Check(Regex.IsMatch("x\n123\n",@"^\d+$",RegexOptions.Multiline),"lines");
        Check(Regex.IsMatch("x\nz",@"\Ax.z\z",RegexOptions.Singleline),"single");
        Check(Regex.IsMatch("café Δ９",@"^\p{L}+ \p{Lu}\p{Nd}$"),"Unicode");
        Check(Regex.IsMatch("カタカナ",@"^\p{IsKatakana}+$"),"Unicode block");
        Check(!Regex.IsMatch("Δ",@"\w",RegexOptions.ECMAScript),"ECMA");
        Check(Regex.IsMatch("bcdf",@"^[a-z-[aeiou]]+$")&&!Regex.IsMatch("bcdaf",@"^[a-z-[aeiou]]+$"),"subtraction");
        Check(Regex.IsMatch("456.8",@"^\d+(?:\.\d{1,2})?$"),"input validation");
        Check(Regex.IsMatch("aB",@"(?i:a)(?-i:B)"),"flags");
        Check(Regex.IsMatch("from",@"(?i)f(?# group )RoM"),"comment");
        Check(Regex.IsMatch("aaabbb",@"^(?<a>a)+(?<-a>b)+(?(a)(?!))$"),"balanced");
        Check(!Regex.IsMatch("aabbb",@"^(?<a>a)+(?<-a>b)+(?(a)(?!))$"),"unbalanced");
        Check(Regex.IsMatch("yes",@"^(y)?(?(1)es|no)$")&&Regex.IsMatch("no",@"^(y)?(?(1)es|no)$"),"conditional");
        var cap=Regex.Match("1:2:3",@"(?<d>\d):?(?<d>\d):?(?<d>\d)").Groups["d"];
        Check(cap.Captures.Count==3&&cap.Captures[0].Index==0&&cap.Captures[1].Value=="2"&&cap.Value=="3","capture history");
        Check(Regex.Matches("ab","").Count==3,"empty match progression");
        Check(Regex.Matches("abcd",@"(a?)*").Count==5,"nullable loop");
        Check(Regex.Match("foo:bar",@"(?<=:)\w+").Index==4,"word");
        Check(Regex.Replace("x15 y9",@"\d+",m=>"["+m.Value+"]")=="x[15] y[9]","delegate");
        Check(Regex.Replace("xxyy",@"(\w)\1","$1")=="xy","replace");
        Check(token.Replace("item-4 item-5","#$1",1)=="#4 item-5","count");
        var rtl=new Regex(@"\d+",RegexOptions.RightToLeft);
        Check(rtl.RightToLeft&&rtl.Match("01 23").Value=="23"&&rtl.Matches("01 23")[1].Value=="01","reverse");
        Check(rtl.Replace("01 23","XX",1)=="01 XX","reverse count");
        var parts=Regex.Split("a/b:c",@"([:/])");
        Check(parts.Length==5&&parts[1]=="/"&&parts[4]=="c","capture split");
        Check(string.Join("|",new Regex(",").Split("a,b,c",2))=="a|b,c","split count");
        Check(Regex.Unescape(Regex.Escape("a b.[c]?+*^#"))=="a b.[c]?+*^#","escape");
        Check(Regex.Unescape(@"\x41\u0042\cJ")=="AB\n","code units");
        Check(token.Match("item-9 item-5",7).Value=="item-5","start at");
        Check(token.Match("x item-9z",2,6).Value=="item-9","range");
        int sum=0;
        foreach(Match m in Regex.Matches("2,4,6",@"\d"))sum+=int.Parse(m.Value);
        Check(sum==12,"enumerator");
        Check(new Regex(@"\d+",RegexOptions.Compiled,TimeSpan.FromMilliseconds(250)).MatchTimeout.TotalMilliseconds==250,"timeout");
        Check(Regex.InfiniteMatchTimeout.TotalMilliseconds==-1,"infinite");
        var original=Regex.CacheSize;
        try{
            Regex.CacheSize=2;
            Check(Regex.CacheSize==2&&Regex.IsMatch("v12",@"^v\d+$"),"cache");
        }finally{Regex.CacheSize=original;}
        bool invalid=false;
        try{Regex.IsMatch("x","[");}catch(ArgumentException){invalid=true;}
        Check(invalid,"bad class");
        invalid=false;
        try{Regex.Match("x",@"(?<bad>");}catch(ArgumentException){invalid=true;}
        Check(invalid,"bad group");
        invalid=false;
        try{new Regex("x",RegexOptions.Multiline,TimeSpan.Zero);}catch(ArgumentOutOfRangeException){invalid=true;}
        Check(invalid,"bad timeout");
        complete=true;
    }
}
