package com.mailslurp.examples.otp.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

/** The create-account form. The email playground asks for an email, the SMS playground for a phone number. */
public class SignUpPage extends BasePage {
    private static final By EMAIL = By.name("email");
    private static final By PHONE = dataTest("phone-number-input");
    private static final By PASSWORD = By.name("password");
    private static final By CREATE_ACCOUNT = dataTest("sign-up-create-account-button");

    SignUpPage(WebDriver driver) {
        super(driver);
    }

    public ConfirmSignUpPage signUpWithEmail(String emailAddress, String password) {
        type(EMAIL, emailAddress);
        type(PASSWORD, password);
        click(CREATE_ACCOUNT);
        return new ConfirmSignUpPage(driver);
    }

    /** The phone field takes the national number; the form's dial-code select supplies +1. */
    public ConfirmSignUpPage signUpWithPhone(String nationalNumber, String password) {
        type(PHONE, nationalNumber);
        type(PASSWORD, password);
        click(CREATE_ACCOUNT);
        return new ConfirmSignUpPage(driver);
    }
}
