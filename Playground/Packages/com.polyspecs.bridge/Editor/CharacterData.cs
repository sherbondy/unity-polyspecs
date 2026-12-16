using System;
using System.Collections.Generic;
using System.Globalization;
using System.Reflection;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Match the Unicode version in the Unity build. Emit category changes,
        // not a megabyte-sized array and not a hand-picked list of alphabets.
        bool categories, supplementary, numbers, upper, lower, readsInternPool;
        readonly HashSet<string> stringLiterals=new HashSet<string>(StringComparer.Ordinal);
        void RequireCharacterInfo(MethodBase method)
        {
            var name=method.Name;
            if(name.StartsWith("ToUpper",StringComparison.Ordinal)){upper=true;return;}
            if(name.StartsWith("ToLower",StringComparison.Ordinal)){lower=true;return;}
            if(name=="GetNumericValue")numbers=true;
            else if(name=="GetUnicodeCategory"||name.StartsWith("Is",StringComparison.Ordinal)&&!name.Contains("Surrogate"))
                categories=true;
            else return;
            if(method.GetParameters()[0].ParameterType==typeof(string))supplementary=true;
        }

        static readonly Dictionary<int,int[]> categoryRuns = new Dictionary<int,int[]>();
        static readonly Dictionary<int,JObject> numberMaps = new Dictionary<int,JObject>();
        internal void CaptureCharacterInfo(JObject data)
        {
            if(readsInternPool){
                var values=new List<string>(stringLiterals);
                values.Sort(StringComparer.Ordinal);
                data["interned"]=new JArray(values);
            }
            int end=supplementary?0x110000:65536;
            if(categories&&!categoryRuns.ContainsKey(end)||numbers&&!numberMaps.ContainsKey(end))
            {
                int previous=-1;
                var runs=new List<int>();
                var values=new JObject();
                for(int i=0;i<end;i++)
                {
                    var pair=i>=65536?char.ConvertFromUtf32(i):null;
                    int current=(int)(i<65536?CharUnicodeInfo.GetUnicodeCategory((char)i):
                        CharUnicodeInfo.GetUnicodeCategory(pair,0));
                    if(previous!=current){runs.Add((i<<5)|current);previous=current;}
                    if(numbers)
                    {
                        var number=i<65536?char.GetNumericValue((char)i):char.GetNumericValue(pair,0);
                        if(number!=-1)values[i.ToString(CultureInfo.InvariantCulture)]=number;
                    }
                }
                categoryRuns[end]=runs.ToArray();
                if(numbers)numberMaps[end]=values;
            }
            if(categories)data["categories"]=new JArray(categoryRuns[end]);
            if(numbers)data["charNumbers"]=numberMaps[end].DeepClone();
            if(!upper&&!lower)return;
            var up=new JObject();var down=new JObject();
            for(int i=0;i<65536;i++)
            {
                var a=char.ToUpperInvariant((char)i);var b=char.ToLowerInvariant((char)i);
                if(upper&&a!=i)up[i.ToString(CultureInfo.InvariantCulture)]=(int)a;
                if(lower&&b!=i)down[i.ToString(CultureInfo.InvariantCulture)]=(int)b;
            }
            if(upper)data["charUpper"]=up;
            if(lower)data["charLower"]=down;
        }
    }
}
