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
        bool needsDatePatterns,needsNamedCultures,enumerateCultures;
        readonly HashSet<int> cultureIds=new HashSet<int>();
        // Retain LCIDs in the argument slot only. Collecting all integers
        // from unrelated methods also retains cultures for sizes and flags.
        void CultureCall(List<Instruction> il,int index,System.Reflection.MethodBase method)
        {
            if(method.DeclaringType!=typeof(CultureInfo)||
                !(method.IsConstructor||method.Name=="GetCultureInfo"))return;
            var parameters=method.GetParameters();
            if(parameters.Length<1||parameters[0].ParameterType!=typeof(int)||index<parameters.Length)return;
            if(parameters.Length>1&&(parameters.Length!=2||parameters[1].ParameterType!=typeof(bool)||
                !il[index-1].code.StartsWith("ldc.i4",StringComparison.Ordinal)))return;
            var value=il[index-parameters.Length];
            if(!value.code.StartsWith("ldc.i4",StringComparison.Ordinal))return;
            int id=value.operand!=null?Convert.ToInt32(value.operand):
                value.code=="ldc.i4.m1"?-1:value.code[value.code.Length-1]-'0';
            if(id>0)cultureIds.Add(id);
        }
        internal bool UsesNumbers {get;private set;}
        internal static bool NumericType(Type t) =>
            t==typeof(byte)||t==typeof(sbyte)||t==typeof(short)||t==typeof(ushort)||t==typeof(int)||t==typeof(uint)||
            t==typeof(long)||t==typeof(ulong)||t==typeof(float)||t==typeof(double)||t==typeof(decimal);
        internal static bool ConvertValue(Type type,string name)=>type==typeof(Convert)&&!name.Contains("Base64");
        // System.Convert(object, ...) dispatches against the boxed receiver.
        // Keep the ordinary managed slots, including explicit implementations
        // on value types and implementations discovered later in the build.
        void ConversionCalls(System.Reflection.MethodBase method,string name)
        {
            UsesManagedText=UsesValueContracts=true;
            var parameters=method.GetParameters();
            if(parameters.Length==0||parameters[0].ParameterType!=typeof(object))return;
            var change=name=="ChangeType";
            if(change&&parameters[1].ParameterType==typeof(Type))typeRequests.Add("get_IsValueType");
            types["$convertSlots"]??=new JObject();
            var table=(JObject)types["$convertSlots"];
            void Keep(string key,Type contract,string member)
            {
                table[key]=VirtualSlot(contract.GetMethod(member));
            }
            if(name=="ToString"){
                ObjectSlot("ToString");
                Keep("Format",typeof(IFormattable),"ToString");
            }
            if(change){
                foreach(var slot in typeof(IConvertible).GetMethods().OrderBy(x=>x.Name,StringComparer.Ordinal)){
                    if(slot.Name=="ToType"&&parameters[1].ParameterType!=typeof(Type))continue;
                    table[slot.Name]=VirtualSlot(slot);
                }
            }else{
                var member=name=="IsDBNull"?"GetTypeCode":name;
                if(typeof(IConvertible).GetMethod(member)!=null)Keep(member,typeof(IConvertible),member);
            }
        }
        void NumberCall(System.Reflection.MethodBase method,Type type,string name)
        {
            var conversion=ConvertValue(type,name);
            if(!(conversion||(type==typeof(UnityEngine.Ray)||type==typeof(UnityEngine.Ray2D))&&name=="ToString"||
               type==typeof(NumberFormatInfo)||type==typeof(CultureInfo)&&name.Contains("NumberFormat")||
               type==typeof(System.Threading.Thread)&&name.Contains("Culture")||
               NumericType(type)&&(name=="Parse"||name=="TryParse"||name=="ToString"||name=="TryFormat")||
               type==typeof(string)&&name=="Format"||type==typeof(System.Text.StringBuilder)&&name=="AppendFormat"))return;
            UsesNumbers=UsesCivilTime=UsesInt64=UsesScheduling=needsDatePatterns=true;
            if(conversion)ConversionCalls(method,name);
            if(type==typeof(NumberFormatInfo)&&name=="set_NativeDigits")UsesManagedText=numbers=supplementary=categories=true;
            if(name=="TryFormat"||name=="Parse"||name=="TryParse")UsesManagedText=true;
            if(conversion&&(name=="ToDecimal"||name=="ChangeType"||method.GetParameters().Any(p=>p.ParameterType==typeof(decimal))))UsesDecimal=true;
        }
        static bool DateType(Type type) => type==typeof(DateTime)||type==typeof(DateTimeOffset);
        bool dateProviders;
        static bool DateProvider(Type type) => type==typeof(DateTimeFormatInfo)||type==typeof(Calendar)||type==typeof(GregorianCalendar);
        static bool DateApi(Type type) => DateType(type)||type==typeof(TimeZoneInfo)||type==typeof(CultureInfo)||type==typeof(CompareInfo)||DateProvider(type);
        void ClockCall(Type type,string method)
        {
            if(!DateApi(type))return;
            if(DateProvider(type)||type==typeof(CultureInfo)&&(method.Contains("DateTimeFormat")||method.Contains("Calendar")||method=="GetFormat")){
                dateProviders=needsDatePatterns=true;
                if(method=="GetFormat"&&type==typeof(CultureInfo))UsesNumbers=true;
            }
            UsesCivilTime=UsesInt64=UsesScheduling=true;
            // Reading CurrentCulture, its parent, or its TextInfo only
            // needs the build and invariant profiles, both retained below.
            if(type==typeof(CultureInfo)||type==typeof(CompareInfo))needsDatePatterns=true;
            if(type==typeof(CultureInfo)&&method=="GetCultures")enumerateCultures=UsesValueContracts=true;
            if(type==typeof(CultureInfo)&&(method==".ctor"||method=="GetCultureInfo"))needsNamedCultures=true;
            if(method.StartsWith("To",StringComparison.Ordinal)&&method.EndsWith("String",StringComparison.Ordinal)||
                method.Contains("Parse")||method=="TryFormat"||method=="GetDateTimeFormats")needsDatePatterns=true;
        }

        // Capture culture data, not editorial strings or machine timezone
        // settings. Named formats come from the same .NET profile as the game.
        internal JObject DatePatterns()
        {
            var data=new JObject();
            if(dateProviders)data["providers"]=true;
            if(!needsDatePatterns)return data;
            var cultures=new JObject();
            var current=CultureInfo.CurrentCulture;
            void Add(CultureInfo c)
            {
                string key=c.Name.ToLowerInvariant();
                if(cultures[key]!=null)return;
                var date=c.DateTimeFormat;
                // Neutral cultures can use a different calendar from a
                // regional child. Keep the complete parent and collation
                // chain even where local calendar math is unavailable.
                bool gregorian=date.Calendar is GregorianCalendar;
                if(!gregorian)
                    report.Warn("PS333",c.Name,"Use a Gregorian provider for dates. Text and numbers use the selected culture.");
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
                    {"name",c.Name},{"gregorian",gregorian},{"sortName",c.CompareInfo.Name},{"parent",c.Parent.Name.ToLowerInvariant()},{"english",c.EnglishName},{"native",c.NativeName},{"lcid",c.LCID},
                    {"lang",c.TwoLetterISOLanguageName},{"iso",c.ThreeLetterISOLanguageName},
                    {"neutral",c.IsNeutralCulture},{"decimal",numbers.NumberDecimalSeparator},{"numbers",symbols},
                    {"dateSeparator",date.DateSeparator},{"timeSeparator",date.TimeSeparator},
                    {"months",new JArray(date.MonthNames)},{"shortMonths",new JArray(date.AbbreviatedMonthNames)},
                    {"genitive",new JArray(date.MonthGenitiveNames)},{"shortGenitive",new JArray(date.AbbreviatedMonthGenitiveNames)},
                    {"week",new JArray(date.DayNames)},{"shortWeek",new JArray(date.AbbreviatedDayNames)},
                    {"era",date.GetEraName(1)},{"am",date.AMDesignator},{"pm",date.PMDesignator},
                    {"twoDigitYearMax",date.Calendar.TwoDigitYearMax},{"patterns",formats}
                };
                if(dateProviders&&gregorian){
                    var profile=(JObject)cultures[key];
                    profile["firstDay"]=(int)date.FirstDayOfWeek;
                    profile["weekRule"]=(int)date.CalendarWeekRule;
                    profile["calendarId"]=(int)((GregorianCalendar)date.Calendar).CalendarType;
                    profile["minWeek"]=new JArray(date.ShortestDayNames);
                    profile["abbrevEra"]=date.GetAbbreviatedEraName(1);
                    profile["calendarName"]=date.NativeCalendarName;
                }
                if(usesTextInfo)cultures[key]["text"]=TextProfile(c);
                if(c.Parent.Name!=c.Name)Add(c.Parent);
            }
            Add(CultureInfo.InvariantCulture);Add(current);
            if(enumerateCultures){
                // Preserve Mono order and the special invariant entry in
                // NeutralCultures without sorting by host locale or LCID.
                var groups=new JArray();
                for(int n=0;n<4;n++){
                    var list=new JArray();
                    foreach(var c in CultureInfo.GetCultures((CultureTypes)n)){
                        Add(c);
                        list.Add(c.Name.ToLowerInvariant());
                    }
                    groups.Add(list);
                }
                data["cultureGroups"]=groups;
            }else if(needsNamedCultures){
                var requests=new HashSet<string>(literalNames,StringComparer.OrdinalIgnoreCase);
                foreach(var c in CultureInfo.GetCultures(CultureTypes.AllCultures).OrderBy(c=>c.Name,StringComparer.Ordinal))
                    if(requests.Contains(c.Name))Add(c);
                foreach(int id in cultureIds.OrderBy(id=>id)){
                    try{Add(CultureInfo.GetCultureInfo(id));}
                    catch(CultureNotFoundException){/* Let the game handle invalid identifiers at runtime. */}
                }
                report.Warn("PS333","Culture lookup","Retains invariant, build culture, literal culture names and direct constant identifiers. Check dynamically selected cultures. Local time uses the Lens host's time zone.");
            }
            data["cultures"]=cultures;
            data["current"]=current.Name.ToLowerInvariant();
            return data;
        }
    }
}
