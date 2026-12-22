using mailslurp.Api;
using NUnit.Framework;
using OpenQA.Selenium;

namespace SeleniumEmailSmsCookbook;

/// <summary>Recipe: request a magic link, check where it points, then open it.</summary>
public class MagicLinkTests : NorthwindTest
{
    // <gen>selenium_csharp_magic_link
    [Test]
    public void AMagicLinkSignsInOnce()
    {
        App.Open("/magic-link");
        Driver.FindElement(By.Id("email")).SendKeys(Inbox.EmailAddress);
        var since = DateTime.UtcNow;
        App.Submit("Email me a link");
        App.WaitForText(Northwind.Status, "We sent a sign-in link");

        var email = Mail.WaitForEmail("Sign in to Northwind Tickets", since);
        var links = new EmailControllerApi(MailSlurp.Config.Value).GetEmailLinks(email.Id).Links;
        // The email also links to the home page and the help centre. Take only the verify link, and
        // refuse it if it points at another host before the browser opens it.
        var link = Messages.PickLink(links, NorthwindApp.Url, "/api/auth/magic-link/verify");

        Driver.Navigate().GoToUrl(link);
        App.WaitForUrl(Northwind.Account);
        Assert.That(App.Text(Northwind.TestId("account-email")), Is.EqualTo(Inbox.EmailAddress));

        // The same link must not sign in again: drop the session and open it a second time.
        Driver.Manage().Cookies.DeleteAllCookies();
        Driver.Navigate().GoToUrl(link);
        App.WaitForUrl(@"/sign-in\?error=INVALID_TOKEN");
        Assert.That(App.Text(Northwind.Alert), Is.EqualTo("That sign-in link is invalid or has expired."));
    }
    // </gen>
}
