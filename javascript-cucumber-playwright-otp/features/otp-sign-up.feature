Feature: Sign up with a one-time code
  New users confirm their account with a six-digit code
  sent by email or by text message before they can sign in.

  @email
  Scenario: Confirm a new account with an email code
    Given a new test inbox
    When I sign up with that email address
    Then I receive a verification code by email
    When I confirm my account with the code
    Then I can sign in to my new account

  @sms
  Scenario: Confirm a new account with an SMS code
    Given a test phone number
    When I sign up with that phone number
    Then I receive a verification code by SMS
    When I confirm my account with the code
    Then I can sign in to my new account
