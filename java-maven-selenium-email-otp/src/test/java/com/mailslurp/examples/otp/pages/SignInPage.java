package com.mailslurp.examples.otp.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

/** The playground's sign-in form, which is also its landing page. */
public class SignInPage extends BasePage {
    private static final By USERNAME = dataTest("username-input");
    private static final By PASSWORD = dataTest("sign-in-password-input");
    private static final By SIGN_IN = dataTest("sign-in-sign-in-button");
    private static final By CREATE_ACCOUNT = dataTest("sign-in-create-account-link");

    public SignInPage(WebDriver driver) {
        super(driver);
    }

    public SignInPage open(String baseUrl) {
        driver.get(baseUrl);
        visible(USERNAME);
        return this;
    }

    public SignUpPage goToSignUp() {
        click(CREATE_ACCOUNT);
        return new SignUpPage(driver);
    }

    public WelcomePage signIn(String username, String password) {
        type(USERNAME, username);
        type(PASSWORD, password);
        click(SIGN_IN);
        return new WelcomePage(driver);
    }
}
