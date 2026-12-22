using System.Text.RegularExpressions;
using OpenQA.Selenium;
using OpenQA.Selenium.Support.UI;

namespace SeleniumEmailSmsCookbook;

/// <summary>Page steps for the Northwind Tickets demo app. Swap these for your own app's locators.</summary>
public class Northwind(IWebDriver driver, WebDriverWait wait)
{
    /// <summary>The account page, with or without a notice such as ?notice=welcome.</summary>
    public const string Account = @"/account(\?.*)?$";
    public static readonly By Heading = By.TagName("h1");
    public static readonly By Status = By.CssSelector("[role=status]");
    public static readonly By Alert = By.CssSelector("[role=alert]");

    public static By TestId(string id) => By.CssSelector($"[data-testid='{id}']");
    public static By Button(string text) => By.XPath($"//button[normalize-space()='{text}']");
    public static string NewPassword() => $"Nw-{Guid.NewGuid()}";

    public void Open(string path) => driver.Navigate().GoToUrl(NorthwindApp.Url + path);
    public string Text(By locator) => driver.FindElement(locator).Text;

    /// <summary>Browser waits: they poll the page every 500 ms until the condition holds or 10 s pass.</summary>
    public void WaitForText(By locator, string text) => wait.Until(d => d.FindElement(locator).Text.Contains(text));
    public void WaitForUrl(string pattern) => wait.Until(d => Regex.IsMatch(d.Url, pattern));

    // <gen>selenium_csharp_submit
    /// <summary>Click a form button and wait until the browser has replaced the page. Every form here
    /// posts to the server, and a check that runs before the new page arrives can read the old one.</summary>
    public void Submit(string buttonText)
    {
        var oldPage = driver.FindElement(By.TagName("html"));
        driver.FindElement(Button(buttonText)).Click();
        wait.Until(d =>
        {
            try { _ = oldPage.Enabled; return false; } // still the old page
            catch (StaleElementReferenceException) { return true; }
            // Chrome sometimes reports an element from the previous page this way instead of as stale.
            catch (WebDriverException e) when (e.Message.Contains("does not belong to the document")) { return true; }
        });
    }
    // </gen>

    // <gen>selenium_csharp_sign_up_steps
    /// <summary>Fill in the sign-up form and return the time of the click, so the email wait ignores anything older.</summary>
    public DateTime SignUp(string name, string email, string password)
    {
        Open("/sign-up");
        driver.FindElement(By.Id("name")).SendKeys(name);
        driver.FindElement(By.Id("email")).SendKeys(email);
        driver.FindElement(By.Id("password")).SendKeys(password);
        var since = DateTime.UtcNow;
        Submit("Create account");
        WaitForText(Heading, "Check your email");
        return since;
    }

    public void SubmitEmailCode(string code)
    {
        driver.FindElement(By.Id("code")).SendKeys(code);
        Submit("Verify email");
    }
    // </gen>

    public string CreateVerifiedAccount(Mail mail, string email, string name)
    {
        var password = NewPassword();
        var since = SignUp(name, email, password);
        var verification = mail.WaitForEmail("Verify your email", since);
        SubmitEmailCode(Messages.ExtractCode(verification.Body, "verification code is"));
        WaitForUrl(Account);
        return password;
    }

    public void SignIn(string email, string password)
    {
        Open("/sign-in");
        driver.FindElement(By.Id("email")).SendKeys(email);
        driver.FindElement(By.Id("password")).SendKeys(password);
        Submit("Sign in");
    }

    public void SignOut()
    {
        Submit("Sign out");
        WaitForText(Heading, "Sign in");
    }
}
