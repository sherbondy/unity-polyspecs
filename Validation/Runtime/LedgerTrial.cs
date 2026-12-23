// Each call also runs in an independent Unity player. The Lens gets no
// expected results. The observer records the exact UTF-16 code units.
public sealed class LedgerTrial : UnityEngine.MonoBehaviour
{
    public const int Count = 16;
    public int step;
    public string label;
    public string value;
    void Update()
    {
        if (step >= Count)
            return;
        switch (step)
        {
            case 0:
                value = PolySpecs.Validation.Ledger.Tokens.TokensCases.Doc();
                label = "TokensDoc";
                break;
            case 1:
                value = PolySpecs.Validation.Ledger.Tokens.TokensCases.ArrayDoc();
                label = "TokensArrayDoc";
                break;
            case 2:
                value = PolySpecs.Validation.Ledger.Tokens.TokensCases.Save();
                label = "TokensSave";
                break;
            case 3:
                value = PolySpecs.Validation.Ledger.Tokens.TokensCases.Parse();
                label = "TokensParse";
                break;
            case 4:
                value = PolySpecs.Validation.Ledger.Tokens.TokensCases.Big();
                label = "TokensBig";
                break;
            case 5:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Contract();
                label = "SavesContract";
                break;
            case 6:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.ConvertPacked();
                label = "SavesConvertPacked";
                break;
            case 7:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Camel();
                label = "SavesCamel";
                break;
            case 8:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Refs();
                label = "SavesRefs";
                break;
            case 9:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Profile();
                label = "SavesProfile";
                break;
            case 10:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.JPath();
                label = "SavesJPath";
                break;
            case 11:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Extra();
                label = "SavesExtra";
                break;
            case 12:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Invalid();
                label = "SavesInvalid";
                break;
            case 13:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Anonymous();
                label = "SavesAnonymous";
                break;
            case 14:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Grid();
                label = "SavesGrid";
                break;
            case 15:
                value = PolySpecs.Validation.Ledger.Saves.SavesCases.Dynamic();
                label = "SavesDynamic";
                break;
            default:
                throw new System.InvalidOperationException();
        }

        ++step;
    }
}

namespace PolySpecs.Validation.Ledger.Tokens
{
    using System;
    using System.Collections.Generic;
    using System.Globalization;
    using System.IO;
    using System.Numerics;
    using System.Text;
    using System.Threading.Tasks;
    using Newtonsoft.Json;
    using Newtonsoft.Json.Linq;
    using System.Linq;

    public class Profile
    {
        public string Alias { get; set; }

        public int Level;
        public Dictionary<string, float> Scores = new Dictionary<string, float>();
        public List<bool> Flags;
    }

    public static class TokensCases
    {
        const string record = "{\"Alias\":\"Atlas\",\"Level\":3,\"Scores\":{\"sun\":3.5,\"moon\":12.75},\"Flags\":[true,false]}";
        public static string Doc()
        {
            var root = JObject.Parse(record);
            root["Level"] = 4;
            return root["Alias"].Value<string>() + " " + root["Level"].Value<int>() + " " + root.SelectToken("Scores.moon").Value<float>();
        }

        public static string ArrayDoc()
        {
            var doc = JArray.Parse("[1,2,3,5,8]");
            doc.Add(13);
            doc.RemoveAt(4);
            return doc.Count + "/" + doc.Last.Value<int>();
        }

        public static string Save()
        {
            var p = JsonConvert.DeserializeObject<Profile>(record);
            p.Level++;
            return JsonConvert.SerializeObject(p);
        }

        public static string Parse()
        {
            const string data = "{\"n\":256796763231537291886797390131,\"price\":-3.150e2,\"flag\":true,\"missing\":null,\"tags\":[\"cr\\nlf\",\"\\u2603\",\"🥭\"]}";
            var builder = new StringBuilder();
            using (var source = new StringReader(data))
            using (var reader = new JsonTextReader(source)
            {
                DateParseHandling = DateParseHandling.None
            }

            )
            using (var dest = new StringWriter(builder, CultureInfo.InvariantCulture))
            using (var writer = new JsonTextWriter(dest))
            {
                while (reader.Read())
                {
                    if (reader.TokenType == JsonToken.Integer && reader.Value is BigInteger n)
                        writer.WriteValue((object)(n + 42));
                    else
                        writer.WriteToken(reader, false);
                }

                writer.Flush();
            }

            return builder.ToString();
        }

        public static string Big()
        {
            var n = BigInteger.Parse("23434543543788467524232444", CultureInfo.InvariantCulture);
            var d = new BigInteger(67217.0);
            var q = BigInteger.DivRem(n * d + n, d, out var r);
            var raw = new BigInteger(q.ToByteArray());
            return raw.ToString(CultureInfo.InvariantCulture) + " " + r.ToString();
        }
    }
}

namespace PolySpecs.Validation.Ledger.Saves
{
    using System;
    using System.IO;
    using System.Text;
    using System.Linq;
    using System.Globalization;
    using System.Collections;
    using System.Collections.Generic;
    using Newtonsoft.Json;
    using Newtonsoft.Json.Linq;
    using Newtonsoft.Json.Serialization;
    using Newtonsoft.Json.Converters;

    [JsonObject(MemberSerialization.OptIn)]
    public sealed class Item
    {
        [JsonProperty("n", Required = Required.Always, Order = 1)]
        public string Name { get; }

        [JsonProperty("tier", Order = -2)]
        [JsonConverter(typeof(StringEnumConverter))]
        public Tier Level { get; private set; }

        [JsonProperty]
        public int? Durability;
        [JsonExtensionData]
        IDictionary<string, JToken> other;
        [JsonConstructor]
        public Item([JsonProperty("n")] string label, Tier tier)
        {
            Name = label.Trim().ToUpperInvariant();
            Level = tier;
        }

        public bool ShouldSerializeDurability()
        {
            return Durability.HasValue && Durability > 0;
        }

        public string Notes => other["variant"].ToObject<string>();
    }

    public enum Tier
    {
        None,
        Rare,
        Epic
    }

    public struct Coord
    {
        public int X, Y;
    }

    public sealed class Packed : JsonConverter<Coord>
    {
        public override void WriteJson(JsonWriter w, Coord p, JsonSerializer s)
        {
            w.WriteValue(((long)p.X << 16) | (uint)p.Y);
        }

        public override Coord ReadJson(JsonReader r, Type t, Coord old, bool has, JsonSerializer s)
        {
            var k = Convert.ToInt32(r.Value);
            return new Coord
            {
                X = k >> 16,
                Y = k & 65535
            };
        }
    }

    public sealed class Node
    {
        public Node Parent;
        public string Name;
        [JsonIgnore]
        public bool Skip;
        public Node Child { get; set; }
    }

    public sealed class Info
    {
        public Guid PlayerId;
        public DateTime When;
        public DateTimeOffset Stamp;
        public decimal Balance;
        public byte[] Image;
        public TimeSpan Duration;
        public Uri Endpoint;
        public List<bool?> Flags;
        public Dictionary<int, double> Amounts;
    }

    public static class SavesCases
    {
        const string eq = "[{\"n\":\" axe \",\"variant\":\"gold\",\"tier\":\"rare\",\"Durability\":null},{\"n\":\"Net\",\"tier\":\"Epic\",\"Durability\":67,\"variant\":\"none\"}]";
        public static string Contract()
        {
            Item[] items = JsonConvert.DeserializeObject<Item[]>(eq);
            return items[0].Notes + " " + items[1].Level + " " + JsonConvert.SerializeObject(items);
        }

        public static string ConvertPacked()
        {
            Coord[] points =
            {
                new Coord
                {
                    X = 123,
                    Y = 42
                },
                new Coord
                {
                    X = 19,
                    Y = 201
                }
            };
            var cfg = new JsonSerializerSettings
            {
                Converters =
                {
                    new Packed()
                }
            };
            var text = JsonConvert.SerializeObject(points, cfg);
            var back = JsonConvert.DeserializeObject<List<Coord>>(text, cfg);
            return text + " " + (back[0].X + back[1].Y);
        }

        public static string Camel()
        {
            var plan = new Node
            {
                Name = "Root",
                Child = new Node
                {
                    Name = "Blue"
                }
            };
            plan.Child.Parent = plan;
            var cfg = new JsonSerializerSettings
            {
                ReferenceLoopHandling = ReferenceLoopHandling.Ignore,
                NullValueHandling = NullValueHandling.Ignore,
                ContractResolver = new CamelCasePropertyNamesContractResolver()
            };
            return JsonConvert.SerializeObject(plan, cfg);
        }

        public static string Refs()
        {
            var p = new Node
            {
                Name = "Root",
                Child = new Node
                {
                    Name = "Red"
                }
            };
            p.Child.Parent = p;
            var cfg = new JsonSerializerSettings
            {
                PreserveReferencesHandling = PreserveReferencesHandling.Objects
            };
            var txt = JsonConvert.SerializeObject(p, cfg);
            var q = JsonConvert.DeserializeObject<Node>(txt, cfg);
            return txt + " " + object.ReferenceEquals(q, q.Child.Parent);
        }

        public static string Profile()
        {
            const string p = "{\"PlayerId\":\"e04ef941-fe42-4b09-a41b-cd01aa7edb31\",\"When\":\"2023-10-21T15:23:49.5123456Z\",\"Stamp\":\"2023-10-21T15:23:49.5123456-05:30\",\"Balance\":1242.500100,\"Image\":\"BAUHBw==\",\"Duration\":\"01:23:42.0123456\",\"Endpoint\":\"https://example.org/file?x=y\",\"Flags\":[null,true,false],\"Amounts\":{\"1\":0.123,\"3\":1.712}}";
            var o = JsonConvert.DeserializeObject<Info>(p);
            return o.When.Kind + " " + o.Duration.Ticks + " " + o.Amounts[1] + " " + JsonConvert.SerializeObject(o);
        }

        public static string JPath()
        {
            var o = JArray.Parse(eq);
            var p = o.SelectTokens("$[?(@.Durability >= 8)].n").Values<string>().ToArray();
            var copy = (JArray)o.DeepClone();
            copy[0]["n"] = "Mace";
            return string.Join("+", p) + " " + copy[0]["n"] + " " + JToken.DeepEquals(o, copy);
        }

        public static string Extra()
        {
            var p = new Node
            {
                Name = "Root",
                Skip = true
            };
            JsonConvert.PopulateObject("{\"Child\":{\"Name\":\"A\"},\"Skip\":false}", p);
            using (var s = new MemoryStream())
            {
                using (var w = new StreamWriter(s, new UTF8Encoding(false), 128, true))
                {
                    using (var jw = new JsonTextWriter(w))
                    {
                        JsonSerializer.Create().Serialize(jw, p);
                    }
                }

                s.Position = 0;
                using (var reader = new JsonTextReader(new StreamReader(s)))
                {
                    return JsonSerializer.Create().Deserialize<Node>(reader).Child.Name + " " + p.Skip;
                }
            }
        }

        public static string Invalid()
        {
            string err = "";
            try
            {
                JArray.Parse("[1,}");
            }
            catch (JsonReaderException e)
            {
                err += e.LineNumber + "/" + e.LinePosition + " " + e.Path;
            }

            try
            {
                JsonConvert.DeserializeObject<Node>("{\"extra\":true}", new JsonSerializerSettings { MissingMemberHandling = MissingMemberHandling.Error });
            }
            catch (JsonSerializationException e)
            {
                err += " " + e.Path;
            }

            try
            {
                JsonConvert.DeserializeObject<int[]>("[[1]]", new JsonSerializerSettings { MaxDepth = 1 });
            }
            catch (JsonException)
            {
                err += " depth";
            }

            return err;
        }

        public static string Anonymous()
        {
            var shape = new
            {
                score = 0,
                win = false
            };
            var game = JsonConvert.DeserializeAnonymousType("{\"score\":123,\"win\":true}", shape);
            return game.score + " " + game.win + " " + JsonConvert.SerializeObject(game);
        }

        public static string Dynamic()
        {
            dynamic s = JObject.Parse("{\"name\":\"Fox\",\"items\":[{\"value\":13,\"key\":\"oak\"},{\"value\":7,\"key\":\"ore\"}]}");
            s.items[0].value = (int)s.items[1].value + 42;
            return (string)s.name + " " + (int)s.items[0].value + " " + (string)s.items[1].key;
        }

        public static string Grid()
        {
            var xy = new int[2, 3]
            {
                {
                    1,
                    2,
                    3
                },
                {
                    4,
                    5,
                    6
                }
            };
            var s = JsonConvert.SerializeObject(xy);
            var q = JsonConvert.DeserializeObject<int[, ]>(s);
            return s + " " + q[1, 2];
        }
    }
}
