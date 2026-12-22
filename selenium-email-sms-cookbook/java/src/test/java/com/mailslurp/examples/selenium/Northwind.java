package com.mailslurp.examples.selenium;

import static org.openqa.selenium.support.ui.ExpectedConditions.textToBe;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBePresentInElementLocated;
import static org.openqa.selenium.support.ui.ExpectedConditions.urlMatches;

import com.mailslurp.clients.ApiException;
import com.mailslurp.models.Email;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.openqa.selenium.By;
import org.openqa.selenium.StaleElementReferenceException;
import org.openqa.selenium.WebDriverException;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.WebDriverWait;

/**
 * Page steps for the Northwind Tickets demo app. Swap these for your own app's locators; the email
 * and SMS parts of each recipe stay the same.
 */
final class Northwind {
    private final WebDriver driver;
    private final WebDriverWait wait;

    Northwind(WebDriver driver, WebDriverWait wait) {
        this.driver = driver;
        this.wait = wait;
    }

    static String newPassword() {
        return "Nw-" + UUID.randomUUID();
    }

    /** A button by its visible text, the way a person finds it. */
    static By button(String text) {
        return By.xpath("//button[normalize-space()='" + text + "']");
    }

    /** The account page, with or without a notice such as ?notice=welcome. */
    static final String ACCOUNT = "/account(\\?.*)?$";
    static final By HEADING = By.tagName("h1");
    static final By STATUS = By.cssSelector("[role=status]");
    static final By ALERT = By.cssSelector("[role=alert]");

    static By testId(String id) {
        return By.cssSelector("[data-testid='" + id + "']");
    }

    // <gen>selenium_java_submit
    /**
     * Click a form button and wait until the browser has replaced the page. Every form here posts to
     * the server, and a check that runs before the new page arrives can read the old one.
     */
    void submit(String buttonText) {
        WebElement oldPage = driver.findElement(By.tagName("html"));
        driver.findElement(button(buttonText)).click();
        wait.until(d -> {
            try {
                oldPage.isEnabled(); // still the old page
                return false;
            } catch (StaleElementReferenceException e) {
                return true;
            } catch (WebDriverException e) {
                // Chrome sometimes reports an element from the previous page this way instead of as stale.
                if (e.getMessage().contains("does not belong to the document")) return true;
                throw e;
            }
        });
    }
    // </gen>

    void open(String path) {
        driver.get(NorthwindApp.URL + path);
    }

    // <gen>selenium_java_sign_up_steps
    /** Fill in the sign-up form and return the time of the click, so the email wait ignores anything older. */
    OffsetDateTime signUp(String name, String email, String password) {
        open("/sign-up");
        driver.findElement(By.id("name")).sendKeys(name);
        driver.findElement(By.id("email")).sendKeys(email);
        driver.findElement(By.id("password")).sendKeys(password);
        // Only count emails sent after this click. Keep it in UTC: a "+13:00" offset in a query
        // string can be read as a space, and then the inbox listing matches nothing.
        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
        submit("Create account");
        wait.until(textToBe(HEADING, "Check your email")); // a browser wait: the next page is showing
        return since;
    }

    void submitEmailCode(String code) {
        driver.findElement(By.id("code")).sendKeys(code);
        submit("Verify email");
    }
    // </gen>

    /** Sign up and verify, leaving the browser signed in. Returns the password. */
    String createVerifiedAccount(Mail mail, String email, String name) throws ApiException {
        String password = newPassword();
        OffsetDateTime since = signUp(name, email, password);
        Email verification = mail.waitForEmail("Verify your email", since);
        submitEmailCode(Messages.extractCode(verification.getBody(), "verification code is"));
        wait.until(urlMatches(Northwind.ACCOUNT));
        return password;
    }

    void signIn(String email, String password) {
        open("/sign-in");
        driver.findElement(By.id("email")).sendKeys(email);
        driver.findElement(By.id("password")).sendKeys(password);
        submit("Sign in");
    }

    void signOut() {
        submit("Sign out");
        wait.until(textToBe(HEADING, "Sign in"));
    }

    void waitForStatus(String text) {
        wait.until(textToBePresentInElementLocated(STATUS, text));
    }

    String text(By locator) {
        return driver.findElement(locator).getText();
    }
}
