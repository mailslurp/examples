using System.Diagnostics;
using System.Security.Cryptography;
using NUnit.Framework;

namespace SeleniumEmailSmsCookbook;

// <gen>selenium_csharp_app
/// <summary>Starts the Northwind Tickets demo app once for the whole test run.</summary>
[SetUpFixture]
public class NorthwindApp
{
    public static readonly int Port = int.Parse(Env("APP_PORT", "4330"));
    /// <summary>Where the browser goes, and the origin the app puts in emailed links. For a Grid in
    /// Docker, set APP_BROWSER_HOST=host.docker.internal and APP_HOST=0.0.0.0.</summary>
    public static readonly string Url = $"http://{Env("APP_BROWSER_HOST", "localhost")}:{Port}";
    static readonly string LocalUrl = $"http://127.0.0.1:{Port}";
    static Process? server;

    [OneTimeSetUp]
    public async Task StartApp()
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("MAILSLURP_API_KEY"))) return; // offline tests only
        Directory.CreateDirectory(Output);
        var start = new ProcessStartInfo("node", "server.js")
        {
            WorkingDirectory = Env("APP_DIR", FindAppDir()),
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.Environment["PORT"] = Port.ToString();
        start.Environment["HOST"] = Env("APP_HOST", "127.0.0.1");
        start.Environment["APP_URL"] = Url;
        start.Environment["MAIL_TRANSPORT"] = "mailslurp";
        start.Environment["SMS_TRANSPORT"] = "memory";
        start.Environment["TEST_OUTBOX_TOKEN"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        server = Process.Start(start)!;
        var log = TextWriter.Synchronized(new StreamWriter(Path.Combine(Output, "northwind-app.log")) { AutoFlush = true });
        server.OutputDataReceived += (_, line) => log.WriteLine(line.Data);
        server.ErrorDataReceived += (_, line) => log.WriteLine(line.Data);
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();

        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(1) };
        for (var deadline = DateTime.UtcNow.AddSeconds(30); DateTime.UtcNow < deadline; await Task.Delay(200))
        {
            try { if ((await http.GetAsync($"{LocalUrl}/healthz")).IsSuccessStatusCode) return; }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { }
        }
        throw new InvalidOperationException("Northwind Tickets did not start; see output/northwind-app.log");
    }

    [OneTimeTearDown]
    public void StopApp() => server?.Kill(entireProcessTree: true);
    // </gen>

    public static string Env(string name, string fallback) =>
        Environment.GetEnvironmentVariable(name) is { Length: > 0 } value ? value : fallback;

    /// <summary>output/ beside the project file, for the app log, failure evidence and timings.</summary>
    public static string Output => Path.Combine(ProjectDir, "output");

    static string ProjectDir => Path.GetFullPath(Path.Combine(TestContext.CurrentContext.TestDirectory, "..", "..", ".."));

    static string FindAppDir()
    {
        for (var dir = new DirectoryInfo(ProjectDir); dir != null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "auth-test-app");
            if (Directory.Exists(candidate)) return candidate;
        }
        throw new DirectoryNotFoundException("Set APP_DIR to the auth-test-app folder");
    }
}
