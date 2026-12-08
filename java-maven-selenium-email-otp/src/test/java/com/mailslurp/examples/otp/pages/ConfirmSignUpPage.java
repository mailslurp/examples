package com.mailslurp.examples.otp.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

/** Shown after sign-up: the app has sent a code and waits for it. */
public class ConfirmSignUpPage extends BasePage {
    private static final By CODE = dataTest("confirm-sign-up-confirmation-code-input");
    private static final By CONFIRM = dataTest("confirm-sign-up-confirm-button");

    ConfirmSignUpPage(WebDriver driver) {
        super(driver);
    }

    /** Returns once the code field is on screen, so the app has accepted the sign-up. */
    public ConfirmSignUpPage awaitCodeField() {
        visible(CODE);
        return this;
    }

    public ConfirmSignUpPage enterCode(String code) {
        type(CODE, code);
        return this;
    }

    public SignInPage submit() {
        click(CONFIRM);
        return new SignInPage(driver);
    }
}
