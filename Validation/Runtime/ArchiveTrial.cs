// Each call also runs in an independent Unity player. The Lens gets no
// expected results. The observer records the exact UTF-16 code units.
public sealed class ArchiveTrial : UnityEngine.MonoBehaviour
{
    public const int Count = 10;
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
                value = PolySpecs.Validation.Archive.Markup.MarkupCases.Complex();
                label = "MarkupComplex";
                break;
            case 1:
                value = PolySpecs.Validation.Archive.Markup.MarkupCases.Check();
                label = "MarkupCheck";
                break;
            case 2:
                value = PolySpecs.Validation.Archive.Markup.MarkupCases.Save();
                label = "MarkupSave";
                break;
            case 3:
                value = PolySpecs.Validation.Archive.Markup.MarkupCases.Restore();
                label = "MarkupRestore";
                break;
            case 4:
                value = PolySpecs.Validation.Archive.History.HistoryCases.Table();
                label = "HistoryTable";
                break;
            case 5:
                value = PolySpecs.Validation.Archive.History.HistoryCases.Duration();
                label = "HistoryDuration";
                break;
            case 6:
                value = PolySpecs.Validation.Archive.History.HistoryCases.Keys();
                label = "HistoryKeys";
                break;
            case 7:
                value = PolySpecs.Validation.Archive.Serialization.SerializationCases.Data();
                label = "SerializationData";
                break;
            case 8:
                value = PolySpecs.Validation.Archive.Serialization.SerializationCases.Table();
                label = "SerializationTable";
                break;
            case 9:
                value = PolySpecs.Validation.Archive.Serialization.SerializationCases.Storage();
                label = "SerializationStorage";
                break;
            default:
                throw new System.InvalidOperationException();
        }

        ++step;
    }
}

namespace PolySpecs.Validation.Archive.Markup
{
    using System;
    using System.Xml;
    using System.Xml.Serialization;
    using System.IO;
    using System.Collections.Generic;

    [XmlRoot("hero")]
    public class Player
    {
        [XmlAttribute("rank")]
        public int Level;
        [XmlElement("tag")]
        public string Alias { get; set; }

        [XmlIgnore]
        public int Id;
    }

    public enum Aim
    {
        Dawn,
        Dusk
    }

    [XmlInclude(typeof(Air))]
    public class Animal
    {
        [XmlAttribute]
        public string Tag;
    }

    public class Air : Animal
    {
        public int Wing;
    }

    [XmlRoot("register", Namespace = "urn:test:items")]
    public class Register
    {
        public Aim Hour;
        [XmlArray("pack")]
        [XmlArrayItem("item")]
        public List<Player> Players { get; set; } = new List<Player>();

        [XmlElement(IsNullable = true)]
        public int? Code;
        [XmlElement("bird", typeof(Air))]
        public Animal Pet;
        public byte[] Icon;
    }

    public static class MarkupCases
    {
        public static string Complex()
        {
            var xml = new XmlSerializer(typeof(Register));
            var v = new Register
            {
                Hour = Aim.Dusk,
                Pet = new Air
                {
                    Tag = "jay",
                    Wing = 8
                },
                Icon = new byte[]
                {
                    2,
                    1,
                    12
                }
            };
            v.Players.Add(new Player { Level = 9, Alias = "ñ 😀<&" });
            v.Players.Add(new Player { Level = 7, Alias = "Sun" });
            var b = new MemoryStream();
            xml.Serialize(b, v);
            b.Position = 0;
            Register q = (Register)xml.Deserialize(b);
            return q.Hour + "/" + q.Code.HasValue + "/" + q.Players.Count + "/" + q.Players[0].Alias + "/" + q.Players[1].Level + "/" + ((Air)q.Pet).Wing + "/" + q.Pet.Tag + "/" + q.Icon[2];
        }

        public static string Check()
        {
            var factory = new XmlSerializerFactory();
            var xml = factory.CreateSerializer(typeof(Player));
            var r = XmlReader.Create(new StringReader("<hero rank='11'/>"));
            bool ok = xml.CanDeserialize(r);
            var v = (Player)xml.Deserialize(r);
            bool bad = false;
            try
            {
                xml.Deserialize(new StringReader("<wrong/>"));
            }
            catch (InvalidOperationException)
            {
                bad = true;
            }

            return ok + "/" + bad + "/" + v.Level;
        }

        public static string Save()
        {
            var xml = new XmlSerializer(typeof(Player));
            var w = new StringWriter();
            xml.Serialize(w, new Player { Level = 5, Alias = "river<&>", Id = 4 });
            return w.ToString().Replace("\n", "_");
        }

        public static string Restore()
        {
            var xml = new XmlSerializer(typeof(Player));
            var v = (Player)xml.Deserialize(new StringReader("<hero rank='9'><tag>rain &amp; sun</tag><unused/></hero>"));
            return v.Level + "/" + v.Alias + "/" + v.Id;
        }
    }
}

namespace PolySpecs.Validation.Archive.History
{
    using System;
    using System.Collections.Generic;
    using System.Data;

    public static class HistoryCases
    {
        static void Check(bool val, string key)
        {
            if (!val)
                throw new Exception(key);
        }

        public static string Table()
        {
            var ds = new DataSet("Ledger");
            var t = new DataTable("Players");
            ds.Tables.Add(t);
            var id = t.Columns.Add("Key", typeof(int));
            t.Columns.Add("Name", typeof(string));
            t.Columns.Add("Health", typeof(float));
            var row = t.NewRow();
            row["Key"] = 1;
            row["Name"] = "Bolt";
            t.Rows.Add(row);
            Check(row.IsNull("Health") && (int)row[0] == 1 && row.Table == t, "values");
            row.BeginEdit();
            row["Name"] = "Gem";
            row.EndEdit();
            t.Rows.Add(2, "Rock", 16.0f);
            ds.AcceptChanges();
            row["Health"] = 5.0f;
            Check(row.RowState == DataRowState.Modified && row.HasVersion(DataRowVersion.Original), "state");
            row.RejectChanges();
            int sum = 0;
            foreach (DataRow r in t.Rows)
                sum += (int)r[0];
            return ds.Tables["Players"].TableName + " " + row["Name"] + " " + sum + " " + row.IsNull(2);
        }

        public static string Duration()
        {
            var culture = System.Globalization.CultureInfo.GetCultureInfo("fr-FR");
            TimeSpan a, b, c, d;
            var ok = TimeSpan.TryParse("1:02:03", out a) && a.Ticks == 37230000000L;
            var good = TimeSpan.TryParse("00:00:03,125", culture, out b);
            var exact = TimeSpan.TryParseExact("17:35", "hh\\:mm", culture, out c);
            var fail = TimeSpan.TryParse("07:99:99", out d);
            return ok + " " + good + " " + b.Ticks + " " + exact + " " + c.TotalMinutes + " " + fail + " " + TimeSpan.Parse("1.00:30:02").Ticks;
        }

        public static string Keys()
        {
            var table = new DataTable("Scores");
            table.Columns.Add("Id", typeof(int));
            table.Columns.Add("Score", typeof(double));
            table.PrimaryKey = new[]
            {
                table.Columns[0]
            };
            table.Rows.Add(1, 3);
            table.Rows.Add(2, 4);
            var q = table.Rows.Find(2);
            return q[1] + " " + table.Compute("Sum(Score)", null) + " " + table.Select("Score >= 4").Length;
        }
    }
}

namespace PolySpecs.Validation.Archive.Serialization
{
    using System;
    using System.Runtime.Serialization;
    using System.Collections;
    using System.IO;

    public static class SerializationCases
    {
        public static string Data()
        {
            var e = new Exception("data", new Exception("cause"));
            var s = new SerializationInfo(typeof(Exception), new FormatterConverter());
            e.GetObjectData(s, new StreamingContext());
            string m = s.GetString("Message");
            string n = ((Exception)s.GetValue("InnerException", typeof(Exception))).Message;
            return s.MemberCount + "/" + m + "/" + n + "/" + s.GetInt32("HResult");
        }

        public static string Table()
        {
            var t = new Hashtable(new CaseInsensitiveHashCodeProvider(System.Globalization.CultureInfo.InvariantCulture), CaseInsensitiveComparer.DefaultInvariant);
            t.Add("word", 12);
            return t.Contains("WORD") + "/" + t.Count;
        }

        public static string Storage()
        {
            var api = typeof(FileStream);
            var m = api.GetConstructor(new[] { typeof(IntPtr), typeof(FileAccess) });
            var alt = api.GetConstructor(new[] { typeof(string), typeof(FileMode) });
            return api.GetConstructors().Length + "/" + (m != null) + "/" + (alt != null);
        }
    }
}
