using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesCivilTime {get;private set;}
        bool needsDatePatterns,needsNamedCultures;
        internal bool UsesNumbers {get;private set;}
        internal static bool NumericType(Type t) =>
            t==typeof(byte)||t==typeof(sbyte)||t==typeof(short)||t==typeof(ushort)||t==typeof(int)||t==typeof(uint)||
            t==typeof(long)||t==typeof(ulong)||t==typeof(float)||t==typeof(double)||t==typeof(decimal);
        internal static bool ConvertValue(Type type,string name)=>type==typeof(Convert)&&!name.Contains("Base64");
        void NumberCall(System.Reflection.MethodBase method,Type type,string name)
        {
            var conversion=ConvertValue(type,name);
            if(!(conversion||type==typeof(NumberFormatInfo)||type==typeof(CultureInfo)&&name.Contains("NumberFormat")||
               type==typeof(System.Threading.Thread)&&name.Contains("Culture")||
               NumericType(type)&&(name=="Parse"||name=="TryParse"||name=="ToString"||name=="TryFormat")||
               type==typeof(string)&&name=="Format"||type==typeof(System.Text.StringBuilder)&&name=="AppendFormat"))return;
            UsesNumbers=UsesCivilTime=UsesInt64=UsesScheduling=needsDatePatterns=true;
            if(conversion)UsesManagedText=UsesValueContracts=true;
            if(type==typeof(NumberFormatInfo)&&name=="set_NativeDigits")UsesManagedText=numbers=supplementary=categories=true;
            if(name=="TryFormat"||name=="Parse"||name=="TryParse")UsesManagedText=true;
            if(conversion&&(name=="ToDecimal"||name=="ChangeType"||method.GetParameters().Any(p=>p.ParameterType==typeof(decimal))))UsesDecimal=true;
        }
        static bool DateType(Type type) => type==typeof(DateTime)||type==typeof(DateTimeOffset);
        static bool DateApi(Type type) => DateType(type)||type==typeof(CultureInfo);
        void ClockCall(Type type,string method)
        {
            if(!DateApi(type))return;
            UsesCivilTime=UsesInt64=UsesScheduling=true;
            if(type==typeof(CultureInfo))needsNamedCultures=needsDatePatterns=true;
            if(method.StartsWith("To",StringComparison.Ordinal)&&method.EndsWith("String",StringComparison.Ordinal)||
                method.Contains("Parse")||method=="TryFormat"||method=="GetDateTimeFormats")needsDatePatterns=true;
        }

        // Capture culture data, not editorial strings or machine timezone
        // settings. Named formats come from the same .NET profile as the game.
        internal JObject DatePatterns()
        {
            var data=new JObject();
            if(!needsDatePatterns)return data;
            var cultures=new JObject();
            var current=CultureInfo.CurrentCulture;
            void Add(CultureInfo c)
            {
                string key=c.Name.ToLowerInvariant();
                if(cultures[key]!=null)return;
                var date=c.DateTimeFormat;
                if(date.Calendar is not GregorianCalendar){
                    report.Warn("PS333",c.Name,"Only Gregorian date patterns are available. Use an explicit Gregorian format provider for this culture.");
                    return;
                }
                var formats=new JObject();
                foreach(char ch in "dDtTyYM")
                    formats[ch.ToString()]=new JArray(date.GetAllDateTimePatterns(ch));
                var numbers=c.NumberFormat;
                var symbols=new JObject();
                if(UsesNumbers)foreach(var property in typeof(NumberFormatInfo).GetProperties()
                    .Where(p=>p.CanWrite&&p.GetMethod?.IsStatic==false).OrderBy(p=>p.Name,StringComparer.Ordinal)){
                    var value=property.GetValue(numbers);
                    symbols[property.Name]=value is Enum symbol?new JValue(Convert.ToInt32(symbol)):JToken.FromObject(value);
                }
                cultures[key]=new JObject{
                    {"name",c.Name},{"english",c.EnglishName},{"native",c.NativeName},{"lcid",c.LCID},
                    {"lang",c.TwoLetterISOLanguageName},{"iso",c.ThreeLetterISOLanguageName},
                    {"neutral",c.IsNeutralCulture},{"decimal",numbers.NumberDecimalSeparator},{"numbers",symbols},
                    {"dateSeparator",date.DateSeparator},{"timeSeparator",date.TimeSeparator},
                    {"months",new JArray(date.MonthNames)},{"shortMonths",new JArray(date.AbbreviatedMonthNames)},
                    {"genitive",new JArray(date.MonthGenitiveNames)},{"shortGenitive",new JArray(date.AbbreviatedMonthGenitiveNames)},
                    {"week",new JArray(date.DayNames)},{"shortWeek",new JArray(date.AbbreviatedDayNames)},
                    {"era",date.GetEraName(1)},{"am",date.AMDesignator},{"pm",date.PMDesignator},
                    {"twoDigitYearMax",date.Calendar.TwoDigitYearMax},{"patterns",formats}
                };
            }
            Add(CultureInfo.InvariantCulture);Add(current);
            if(needsNamedCultures){
                var requests=new HashSet<string>(literalNames,StringComparer.OrdinalIgnoreCase);
                foreach(var c in CultureInfo.GetCultures(CultureTypes.AllCultures).OrderBy(c=>c.Name,StringComparer.Ordinal))
                    if(requests.Contains(c.Name))Add(c);
                report.Warn("PS333","Date formats","Retains invariant, build culture and literal Gregorian culture names. Dynamic cultures need a retained name. Local time uses the Lens host's time zone.");
            }
            data["cultures"]=cultures;
            data["current"]=current.Name.ToLowerInvariant();
            return data;
        }
    }
}
