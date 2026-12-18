# Submitting to the Chrome Web Store

What to do in the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole)
to publish version 0.2.0. Copy the text from [STORE_LISTING.md](STORE_LISTING.md).

## Before you start

1. Sign in to the dashboard with the Google account that should own the listing (ideally a
   MailSlurp team account, not a personal one) and register as a developer. Google charges a
   one-time registration fee.
2. In **Account**, set the publisher name to `MailSlurp`, add a contact email and verify it. Chrome
   will not publish an item until the contact email is verified.
3. Optional: in **Account**, verify `mailslurp.com` through Google Search Console so the listing can
   show it as the official site.

## Build the package

From `esp-device-preview-extension/`:

```bash
npm install
npm test
npm run test:e2e
npm run build
```

Upload `dist/esp-device-preview-extension-0.2.0.zip`.

## Create the item

1. Click **New item** and upload the zip.
2. **Package** tab: check the name `MailSlurp Email Preview: real device screenshots`, version
   `0.2.0` and the summary. They come from `manifest.json`.
3. **Store listing** tab:
   - **Description**: paste the description block.
   - **Category**: Developer Tools.
   - **Language**: English.
   - **Store icon**: `icons/icon-128.png`.
   - **Screenshots**: upload `store/screenshot-1-editor-button.png`,
     `store/screenshot-2-any-page-insert.png`, `store/screenshot-3-results-ready.png` and
     `store/screenshot-4-test-send-field.png`, in that order.
   - **Small promo tile**: `store/promo-small-440x280.png`. Leave the marquee tile empty.
   - **Homepage URL**: `https://www.mailslurp.com/docs/device-renders/`.
   - **Support URL**: `https://www.mailslurp.com/support/`.
   - **Mature content**: No.
4. **Privacy** tab:
   - **Single purpose**: paste the single purpose text.
   - **Permission justifications**: paste the texts for `activeTab`, `scripting`, `storage` and
     the host permission.
   - **Remote code**: No.
   - **Data usage**: tick **Authentication information** only, then tick the three certifications.
   - **Privacy policy URL**:
     `https://github.com/mailslurp/examples/blob/master/esp-device-preview-extension/store/PRIVACY.md`
5. **Distribution** tab: Free, all regions, and **Public** (or **Unlisted** to share the link
   before it appears in search).
6. **Test instructions** tab: paste the test instructions. If you want reviewers to use a ready
   account, create a dedicated reviewer MailSlurp account and enter its email and password there.
7. Click **Submit for review**. Leave "Publish automatically after review" on, or turn it off to
   choose the release time yourself.

Review usually takes a few days. Google emails the contact address if a reviewer asks for changes.

## Before or soon after launch

- Raise `recommendedVersion` in the API's `/extensions/v1/config` to `0.2.0` once the store version
  is live; `minimumSupportedVersion` can stay at `0.1.0`.
- Once the store listing has a URL, link it from the device preview pages and docs.
- Try **Insert into this page** in a signed-in Gmail and Outlook.com compose window, and the
  **Preview on devices** button in a signed-in Klaviyo account. So far these are tested against
  local pages shaped like them.

## Releasing an update

1. Raise `version` in `manifest.json` and `package.json`.
2. If the change adds a permission, update the README permissions table, `STORE_LISTING.md`,
   `PRIVACY.md` and the permission check in `scripts/build.mjs`. New permissions can disable the
   extension for existing users until they accept them.
3. Run the tests and `npm run build`, then in the dashboard open the item, **Package** >
   **Upload new package**, and submit for review.
