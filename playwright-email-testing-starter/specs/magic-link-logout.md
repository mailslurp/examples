# Signing out ends the emailed session

## Application Overview

The Strawberry App sends a sign-in link by email. A user opens the link, signs out, then returns to the home page in the same browser.

## Test Scenarios

### 1. Email sign-in and logout

**Seed:** `tests/seed.spec.ts`

#### 1.1. Signing out ends the emailed session

**File:** `tests/magic-link-logout.spec.ts`

**Steps:**
  1. Submit the email address of a fresh test inbox.
    - expect: The app acknowledges the sign-in request.
  2. Open the checked confirmation link from that inbox.
    - expect: The dashboard and its logout control are visible.
  3. Choose logout and revisit the application home page in the same context.
    - expect: The login form opens on logout. The home page has no signed-in dashboard.
