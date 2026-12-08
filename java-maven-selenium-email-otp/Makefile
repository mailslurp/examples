-include ../.env

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

.PHONY: test test-sms

# Email OTP sign-up against https://playground.mailslurp.com
test:
	mvn -q test

# Sends one real SMS to the first US number in your account (or MAILSLURP_PHONE_ID).
test-sms:
	RUN_SMS_TEST=true mvn -q test -Dtest=SmsOtpSignUpTest
