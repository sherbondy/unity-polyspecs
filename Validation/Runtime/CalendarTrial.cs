using System;
using System.Globalization;
using System.Collections.Generic;
using UnityEngine;

// Save and restore a timestamp, compare server deadlines and round-trip a
// fixed-offset display time. The game receives no fixture-specific hooks.
public sealed class CalendarTrial : MonoBehaviour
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
        var inv=CultureInfo.InvariantCulture;
        var now=DateTime.UtcNow;
        var here=DateTime.Now;
        Check(now.Kind==DateTimeKind.Utc&&here.Kind==DateTimeKind.Local,"clock kind");
        Check(Math.Abs((now-here.ToUniversalTime()).TotalSeconds)<3,"UTC clock");
        Check(DateTime.Today==here.Date,"today");
        Check(DateTime.MinValue.Ticks==0&&DateTime.MaxValue.Ticks==3155378975999999999L,"date endpoints");
        Check(DateTimeOffset.MaxValue.Ticks==3155378975999999999L&&DateTimeOffset.MinValue.UtcTicks==0,"offset endpoints");
        Check(DateTime.MinValue.DayOfWeek==DayOfWeek.Monday&&DateTime.MaxValue.DayOfWeek==DayOfWeek.Friday,"weekdays");
        Check(DateTime.IsLeapYear(2000)&&!DateTime.IsLeapYear(1900)&&DateTime.DaysInMonth(2024,2)==29,"leap calendar");
        var t=new DateTime(2024,2,29,23,59,58,503,DateTimeKind.Utc).AddTicks(27);
        Check(t.Year==2024&&t.Month==2&&t.Day==29&&t.DayOfYear==60&&t.DayOfWeek==DayOfWeek.Thursday,"date parts");
        Check(t.Hour==23&&t.Minute==59&&t.Second==58&&t.Millisecond==503,"time parts");
        Check(t.TimeOfDay.Ticks==863985030027L&&t.Date.Kind==DateTimeKind.Utc,"time of day");
        Check(t.AddMonths(-12).Day==28&&t.AddYears(4).Day==29&&t.AddMonths(10).Month==12,"month clamp");
        Check(t.AddDays(1).Month==3&&t.AddSeconds(2).Day==1&&t.AddHours(1).Hour==0&&t.AddMinutes(2).Minute==1,"date math");
        Check(t.AddMilliseconds(-.5).Ticks==t.Ticks-10000L&&t.AddMilliseconds(.49)==t,"rounding");
        Check(new DateTime(t.Ticks).Kind==DateTimeKind.Unspecified&&new DateTime(t.Ticks,DateTimeKind.Utc)==t,"tick constructors");
        var period=TimeSpan.FromTicks(90000123L);
        Check(t+period==t.Add(period)&&t.Add(period).Subtract(period)==t,"durations");
        Check((t+period-t).Ticks==90000123L&&t.Subtract(t+period).Ticks==-90000123L,"elapsed ticks");
        Check(DateTime.FromBinary(t.ToBinary())==t&&DateTime.FromBinary(t.ToBinary()).Kind==DateTimeKind.Utc,"binary");
        Check(DateTime.FromFileTimeUtc(t.ToFileTimeUtc())==t&&DateTime.FromFileTime(t.ToFileTime()).ToUniversalTime()==t,"file time");
        Check(DateTime.FromOADate(0)==new DateTime(1899,12,30)&&DateTime.FromOADate(-1.25).ToOADate()==-1.25,"OLE");
        Check(t.ToString("o",inv)=="2024-02-29T23:59:58.5030027Z","ISO round trip");
        Check(t.ToString("R",inv)=="Thu, 29 Feb 2024 23:59:58 GMT","RFC");
        Check(t.ToString("yyyy/MM/dd h:mm:ss.fff tt",inv)=="2024/02/29 11:59:58.503 PM","format pattern");
        Check(t.ToString("D",CultureInfo.GetCultureInfo("en-US"))=="Thursday, February 29, 2024","named culture");
        Check(t.ToString("dd MMMM yyyy",CultureInfo.GetCultureInfo("fr-FR"))=="29 février 2024","month name");
        Check(t.GetDateTimeFormats('d',inv).Length>0,"format inventory");
        string stamp=t.ToString("O",inv);
        var read=DateTime.ParseExact(stamp,"O",inv,DateTimeStyles.RoundtripKind);
        Check(read==t&&read.Kind==DateTimeKind.Utc,"exact round trip");
        Check(DateTime.TryParse("2024-02-29",inv,DateTimeStyles.None,out var parsed)&&parsed==t.Date,"parse");
        Check(!DateTime.TryParse("2023-02-29",out var invalid)&&invalid==DateTime.MinValue,"reject invalid date");
        Check(DateTime.TryParseExact("29/02/2024",new[]{"MM-dd-yyyy","dd/MM/yyyy"},inv,DateTimeStyles.None,out parsed)&&parsed.Month==2,"format list");
        Check(DateTime.Parse("2024-02-29T23:59:58.5030027Z",inv,DateTimeStyles.AdjustToUniversal)==t,"UTC parse");
        DateTimeOffset offset=t;
        var half=offset.ToOffset(TimeSpan.FromMinutes(330));
        Check(half.UtcTicks==t.Ticks&&half.Offset.TotalMinutes==330&&half.DateTime.Kind==DateTimeKind.Unspecified,"offset conversion");
        Check(half.Hour==5&&half.DayOfYear==61&&half.Date==new DateTime(2024,3,1),"local parts");
        Check(half.UtcDateTime==t&&half.ToUniversalTime().Offset==TimeSpan.Zero&&half.LocalDateTime.ToUniversalTime()==t,"zone round trip");
        Check(half==offset&&!half.EqualsExact(offset)&&half.GetHashCode()==offset.GetHashCode(),"same instant");
        Check(half.ToString("O",inv)=="2024-03-01T05:29:58.5030027+05:30","offset text");
        var restored=DateTimeOffset.ParseExact(half.ToString("o",inv),"o",inv);
        Check(half.EqualsExact(restored)&&DateTimeOffset.Compare(restored,offset)==0,"offset parse");
        var epoch=DateTimeOffset.FromUnixTimeMilliseconds(0);
        Check(epoch.UtcDateTime==new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)&&epoch.Ticks==621355968000000000L,"Unix epoch");
        Check(epoch.AddTicks(-1).ToUnixTimeSeconds()==-1&&epoch.AddTicks(-1).ToUnixTimeMilliseconds()==-1,"sub-millisecond floor");
        Check(DateTimeOffset.FromUnixTimeSeconds(-10).UtcTicks==epoch.Ticks-100000000L,"negative timestamp");
        Check(DateTimeOffset.FromFileTime(half.ToFileTime())==half,"offset file time");
        var item=new DateTimeOffset(2020,2,29,23,0,0,TimeSpan.FromHours(-3));
        Check(item.UtcDateTime.Month==3&&item.AddYears(1).Day==28&&item.AddMonths(-1).Month==1,"offset calendar");
        Check(item+period-item==period&&item.Subtract(period).Add(period)==item,"offset duration");
        Check(DateTime.Compare(t,t.AddTicks(1))<0&&t.Equals(DateTime.SpecifyKind(t,DateTimeKind.Unspecified)),"comparison");
        var dates=new List<DateTime>{t,t.AddTicks(-1),DateTime.MinValue};
        dates.Sort();
        Check(dates[0].Ticks==0&&dates[2]==t,"sorted instants");
        var deadlines=new Dictionary<DateTimeOffset,int>{{offset,12}};
        Check(deadlines.TryGetValue(half,out int value)&&value==12,"lookup by UTC instant");
        var buffer=new char[32];
        Check(t.TryFormat(buffer.AsSpan(),out int written,"yyyyMMdd".AsSpan(),inv)&&written==8&&new string(buffer,0,written)=="20240229","span format");
        Check(DateTime.TryParseExact(buffer.AsSpan(0,8),"yyyyMMdd".AsSpan(),inv,DateTimeStyles.None,out parsed)&&parsed==t.Date,"span parse");
        bool rejected=false;
        try{DateTime.MaxValue.AddTicks(1);}catch(ArgumentOutOfRangeException){rejected=true;}
        Check(rejected,"date overflow");
        rejected=false;
        try{new DateTimeOffset(t,TimeSpan.FromHours(1));}catch(ArgumentException){rejected=true;}
        Check(rejected,"inconsistent zone");
        complete=true;
    }
}
