package com.mailslurp.examples.otp.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

/** The signed-in view. */
public class WelcomePage extends BasePage {
    private static final By GREETING = dataTest("greetings-nav");
    private static final By HEADING = By.tagName("h1");

    WelcomePage(WebDriver driver) {
        super(driver);
    }

    /** The nav bar's "Hello ..." greeting and sign-out button only render for a signed-in user. */
    public boolean isSignedIn() {
        return visible(GREETING).isDisplayed();
    }

    public String heading() {
        return visible(HEADING).getText();
    }
}
