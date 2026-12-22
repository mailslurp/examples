using System.Globalization;

namespace SeleniumEmailSmsCookbook;

/// <summary>Wait timings for the cookbook's measured runs: printed, and appended to TIMINGS_FILE when set.</summary>
public class Timings(string file, string test)
{
    const string Header = "run,language,file,test,status,test_ms,wait_kind,wait_label,wait_ms,delivery_ms";
    static readonly object FileLock = new();
    readonly DateTime started = DateTime.UtcNow;
    readonly List<string> waits = [];

    public void RecordWait(string kind, string label, double waitMs, double? deliveryMs)
    {
        var delivery = deliveryMs is { } d ? Math.Round(d).ToString(CultureInfo.InvariantCulture) : "";
        waits.Add($"{kind},{Csv(label)},{Math.Round(waitMs)},{delivery}");
        Console.WriteLine($"{test}: {kind} {label} waited {Math.Round(waitMs)} ms{(deliveryMs is null ? "" : $", delivered {delivery} ms after the action")}");
    }

    public void Finish(string status)
    {
        var target = Environment.GetEnvironmentVariable("TIMINGS_FILE");
        if (string.IsNullOrEmpty(target)) return;
        var run = NorthwindApp.Env("TIMINGS_RUN", "local");
        var testMs = Math.Round((DateTime.UtcNow - started).TotalMilliseconds);
        var prefix = $"{run},csharp,{file},{Csv(test)},{status},{testMs}";
        var rows = waits.Count == 0 ? [$"{prefix},,,,"] : waits.Select(w => $"{prefix},{w}").ToList();
        lock (FileLock)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(target))!);
            if (!File.Exists(target)) File.AppendAllText(target, Header + "\n");
            File.AppendAllLines(target, rows);
        }
    }

    static string Csv(string value) => value.Contains(',') || value.Contains('"') ? $"\"{value.Replace("\"", "\"\"")}\"" : value;
}
