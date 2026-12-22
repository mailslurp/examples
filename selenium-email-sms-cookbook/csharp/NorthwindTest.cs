using mailslurp.Api;
using mailslurp.Model;
using NUnit.Framework;
using NUnit.Framework.Interfaces;
using OpenQA.Selenium;
using OpenQA.Selenium.Chrome;
using OpenQA.Selenium.Remote;
using OpenQA.Selenium.Support.UI;

// Each test gets its own instance, browser and inbox, so NUnit can run them side by side.
[assembly: Parallelizable(ParallelScope.All)]
[assembly: LevelOfParallelism(4)]
[assembly: FixtureLifeCycle(LifeCycle.InstancePerTestCase)]

namespace SeleniumEmailSmsCookbook;

public abstract class NorthwindTest
{
    protected IWebDriver Driver = null!;
    /// <summary>The browser wait: elements, text and URLs. Message waits happen in MailSlurp, not here.</summary>
    protected WebDriverWait Wait = null!;
    protected InboxDto Inbox = null!;
    protected Mail Mail = null!;
    protected Northwind App = null!;
    protected Timings Timings = null!;

    // <gen>selenium_csharp_browser
    public static IWebDriver Chrome()
    {
        var options = new ChromeOptions();
        if (Environment.GetEnvironmentVariable("HEADLESS") != "false") options.AddArgument("--headless=new");
        options.AddArgument("--window-size=1280,900");
        var remote = Environment.GetEnvironmentVariable("SELENIUM_REMOTE_URL");
        // Selenium Manager downloads a matching chromedriver when none is installed.
        return string.IsNullOrEmpty(remote) ? new ChromeDriver(options) : new RemoteWebDriver(new Uri(remote), options);
    }
    // </gen>

    // <gen>selenium_csharp_inbox_per_test
    [SetUp]
    public void NewInboxAndBrowser()
    {
        Timings = new Timings(GetType().Name + ".cs", TestContext.CurrentContext.Test.Name);
        Inbox = new InboxControllerApi(MailSlurp.Config.Value)
            .CreateInboxWithOptions(new CreateInboxDto(expiresIn: 15 * 60_000)); // a safety net if cleanup never runs
        Driver = Chrome();
        Wait = new WebDriverWait(Driver, TimeSpan.FromSeconds(10));
        Mail = new Mail(Inbox, Timings);
        App = new Northwind(Driver, Wait);
    }

    [TearDown]
    public void CloseBrowserAndDeleteInbox()
    {
        var failed = TestContext.CurrentContext.Result.Outcome.Status == TestStatus.Failed;
        Timings?.Finish(failed ? "failed" : "passed");
        try
        {
            if (failed && Driver != null) SaveFailureEvidence();
        }
        finally
        {
            Driver?.Quit();
            if (Inbox != null) new InboxControllerApi(MailSlurp.Config.Value).DeleteInbox(Inbox.Id);
        }
    }
    // </gen>

    // <gen>selenium_csharp_failure_evidence
    /// <summary>A screenshot, the page source and what the inbox received, attached to the NUnit result.</summary>
    void SaveFailureEvidence()
    {
        var dir = Path.Combine(NorthwindApp.Output, "failures", $"{GetType().Name}-{TestContext.CurrentContext.Test.Name}-{DateTime.UtcNow.Ticks}");
        Directory.CreateDirectory(dir);
        var screenshot = Path.Combine(dir, "page.png");
        ((ITakesScreenshot)Driver).GetScreenshot().SaveAsFile(screenshot);
        File.WriteAllText(Path.Combine(dir, "page.html"), Driver.PageSource);
        var received = new InboxControllerApi(MailSlurp.Config.Value).GetEmails(Inbox.Id);
        File.WriteAllLines(Path.Combine(dir, "received-emails.txt"), received.Select(e => $"{e.CreatedAt:O}  {e.Subject}"));
        TestContext.AddTestAttachment(screenshot);
        // Only a count in the console: CI logs can be public. Subjects and the page stay in the files.
        TestContext.Out.WriteLine($"The inbox had {received.Count} email(s). Evidence in {dir}");
    }
    // </gen>
}
