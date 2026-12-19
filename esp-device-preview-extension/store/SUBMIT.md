# Submitting to the Chrome Web Store

What to do in the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole)
to publish version 0.3.2. Copy the text from [STORE_LISTING.md](STORE_LISTING.md).

## Before you start

The publishing account needs [Google 2-Step Verification](https://www.google.com/landing/2step/) enabled before Google will accept the ZIP.

1. Check whether the existing MailSlurp publisher already lists the extension. Use its current item for updates. If an invitation is unavailable, check membership before requesting another. Avoid creating a second publisher or paying twice.
2. For a first registration only, sign in to the dashboard with the Google account that should own the listing (ideally a
   MailSlurp team account, not a personal one) and register as a developer. Google charges a
   one-time registration fee.
3. In **Account**, set the publisher name to `MailSlurp`, add a contact email and verify it. Chrome
   will not publish an item until the contact email is verified.
4. Optional: in **Account**, verify `mailslurp.com` through Google Search Console so the listing can
   show it as the official site.

## Build the package

From `esp-device-preview-extension/`:

```bash
npm ci
npm test
npm run test:e2e
npm run build
npm run test:package
```

Upload `dist/esp-device-preview-extension-0.3.2.zip`.

## Create the item

1. Only if the publisher has no existing item, click **New item** and upload the zip.
2. **Package** tab: check the name `MailSlurp Email Preview: real device screenshots`, version
   `0.3.2` and the summary. They come from `manifest.json`.
3. **Store listing** tab:
   - **Description**: paste the description block.
   - **Category**: Developer Tools.
   - **Language**: English.
   - **Store icon**: `icons/icon-128.png`.
   - **Screenshots**: upload `store/screenshot-1-editor-button.png`,
     `store/screenshot-2-popup-steps.png`, `store/screenshot-3-results-ready.png`
     `store/screenshot-4-recent-previews.png` and `store/screenshot-5-client-results.png`.
   - **Small promo tile**: `store/promo-small-440x280.png`. Use `store/promo-marquee-1400x560.png` for the marquee.
   - **Homepage URL**: `https://www.mailslurp.com/docs/device-renders/`.
   - **Support URL**: `https://www.mailslurp.com/support/`.
   - **Mature content**: No.
4. **Privacy** tab:
   - **Single purpose**: paste the single purpose text.
   - **Permission justifications**: paste the texts for `storage` and the host permission.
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

- Raise `recommendedVersion` in the API's `/extensions/v1/config` to `0.3.2` once the store version
  is live; `minimumSupportedVersion` can stay at `0.1.0`.
- Once the store listing has a URL, link it from the device preview pages and docs.
- Try the **Preview on devices** button in a signed-in Mailchimp and Klaviyo account. So far it
  is tested against local pages shaped like their editors.

## Releasing an update

1. Raise `version` in `manifest.json` and `package.json`.
2. If the change adds a permission, update the README permissions table, `STORE_LISTING.md`,
   `PRIVACY.md` and the permission check in `scripts/build.mjs`. New permissions can disable the
   extension for existing users until they accept them.
3. Run the tests and `npm run build`, then in the dashboard open the item, **Package** >
   **Upload new package**, and submit for review.
