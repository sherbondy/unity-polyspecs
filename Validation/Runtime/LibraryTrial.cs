using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using UnityEngine;
using UnityEngine.Playables;
using UnityEngine.Animations;
using UnityEngine.Rendering;

public sealed class LibraryTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    void Check(bool condition)
    {
        if (!condition) throw new InvalidOperationException("Library step " + checks);
        checks++;
    }
    abstract class Service { public abstract int Cost(); }
    [AttributeUsage(AttributeTargets.Class, Inherited = true)]
    sealed class RankAttribute : Attribute
    {
        public readonly int key;
        public RankAttribute(int key) { this.key = key; }
    }
    [Rank(42)]
    sealed class Worker : Service
    {
        public override int Cost() => 12;
    }
    sealed class Alternate : Service
    {
        public override int Cost() => 23;
    }
    public void Evaluate()
    {
        int count = 0, sum = 0;
        foreach(var a in AppDomain.CurrentDomain.GetAssemblies())
        {
            if(a != typeof(Service).Assembly)continue;
            foreach(var t in a.GetTypes())
            {
                if (!typeof(Service).IsAssignableFrom(t) || t.IsAbstract) continue;
                count++;
                var tags = t.GetCustomAttributes(typeof(RankAttribute),true);
                if(tags.Length>0)sum += ((RankAttribute)tags[0]).key;
            }
        }
        Check(count==2 && sum==42);
        Check(typeof(Service).Assembly.GetExportedTypes().Contains(typeof(LibraryTrial)));
        var plain = new List<DateTime> { new DateTime(2001,3,4), new DateTime(2008,2,29) };
        Check(plain.First(p=>p.Year>2002).Day==29);
        var provider = DateTimeFormatInfo.InvariantInfo;
        var d = new DateTime(2024,2,29,14,36,55);
        Check(provider.IsReadOnly && provider.GetDayName(d.DayOfWeek)=="Thursday");
        Check(d.ToString(provider)=="02/29/2024 14:36:55");
        Check(provider.GetAllDateTimePatterns().Length==34);
        var copy = (DateTimeFormatInfo)provider.Clone();
        var days = copy.DayNames;
        days[4] = "ThuX";
        Check(copy.DayNames[4]=="Thursday");
        copy.DayNames = days;
        copy.ShortDatePattern = "dd/MM/yyyy";
        copy.DateSeparator = ".";
        copy.LongTimePattern = "HH:mm";
        Check(d.ToString("G",copy)=="29.02.2024 14:36");
        Check(d.ToString("dddd",copy)=="ThuX");
        Check(DateTime.ParseExact("29.02.2024","d",copy).Day==29);
        var cloned = (CultureInfo)CultureInfo.InvariantCulture.Clone();
        cloned.DateTimeFormat = copy;
        Check(d.ToString("d",cloned)=="29.02.2024");
        Check(DateTimeFormatInfo.GetInstance(cloned)==copy);
        copy.FullDateTimePattern="mm";
        Check(d.ToString("F",cloned)=="36");
        copy.LongDatePattern="yyyy";
        Check(d.ToString("F",copy)=="2024 14:36");
        Check(provider.GetAllDateTimePatterns('d')[0]=="MM/dd/yyyy");
        Check(copy.Calendar.IsLeapDay(2024,2,29));
        var cal = new GregorianCalendar { TwoDigitYearMax = 2040 };
        Check(cal.ToFourDigitYear(40)==2040 && cal.ToFourDigitYear(41)==1941);
        Check(cal.AddYears(d,1).Day==28 && cal.AddWeeks(d,2).Day==14);
        Check(cal.GetWeekOfYear(new DateTime(2021,1,1),CalendarWeekRule.FirstFourDayWeek,DayOfWeek.Monday)==53);
        Check(cal.GetWeekOfYear(new DateTime(2021,1,4),CalendarWeekRule.FirstFullWeek,DayOfWeek.Monday)==1);
        Check(new DateTime(2024,2,29,cal).Day==29);
        Check(cal.GetDaysInMonth(2024,2)==29 && cal.GetDaysInYear(2100)==365);
        Check(cal.ToDateTime(2024,2,29,14,36,55,0)==d);
        Check(Calendar.ReadOnly(cal).IsReadOnly);
        var inv=Matrix4x4.identity;
        Check(!Matrix4x4.Inverse3DAffine(Matrix4x4.zero,ref inv)&&inv==Matrix4x4.zero);
        var mat = Matrix4x4.TRS(Vector3.up,Quaternion.Euler(10,35,66),new Vector3(1,2,3));
        Check(Matrix4x4.Inverse3DAffine(mat,ref inv));
        Check(Vector3.Distance(inv.MultiplyPoint3x4(mat.MultiplyPoint3x4(Vector3.one)),Vector3.one)<.0001f);
        RenderTargetIdentifier id = "_Buffer";
        var h = RTHandles.Alloc(id,name:"Target");
        Check(h.name=="Target" && h.rt==null && h.nameID==id);
        h.Release();
        var animator=gameObject.AddComponent<Animator>();
        Check(!animator.hasBoundPlayables);
        var graph=PlayableGraph.Create("Tracking");
        try
        {
            var output=AnimationPlayableOutput.Create(graph,"Output",animator);
            Check(animator.hasBoundPlayables);
            output.SetTarget(null);
            Check(!animator.hasBoundPlayables);
        }
        finally {graph.Destroy();}
        summary = "Library PASS";
    }
    void Start() => Evaluate();
}
