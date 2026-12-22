# JobRat for Chrome

Saves the job ad you are looking at to [JobRat](https://jobrat.app), a job application tracker.

Press the JobRat button on a job ad, check the details and save. It reads LinkedIn, Indeed, Glassdoor, and most job boards and company job pages. If it gets something wrong, you can change it before saving, or select the ad's text first and press the button.

## Install

1. Download this repo (Code, then Download ZIP) and unzip it.
2. Open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick the unzipped folder.
3. Press the JobRat button, then "Connect your JobRat".
4. Type the address of your JobRat and press "Sign in to this address". If you already have an account on cloud.jobrat.app, press "Sign in to cloud.jobrat.app" instead; it is not taking new accounts.
5. Sign in and press Allow.

You can connect more than one JobRat. When you do, "Save to" above the save button shows where the job goes and lets you change it.

If Cloudflare Access or another sign-in page sits in front of your JobRat, the extension opens it in a tab. Sign in there and it carries on by itself.

It works in other browsers built on Chrome too, such as Brave and Edge.

## What it can reach

It reads a page only when you press the button. It sends jobs only to the JobRat you connected. When a company shows its ad in a Greenhouse frame, it asks Greenhouse for that ad by its number. The sign-in is kept in Chrome on your computer, and you can remove it in the extension's options or in JobRat under Settings, Claude and other apps.

## When a site changes

The code for each site is in `read.js`. LinkedIn, Indeed and Glassdoor change their pages without notice. If a field comes out empty, you can still type it in before saving.

If a site stops working, open an issue with the site's name and a link to the ad.

## Licence

[AGPL-3.0](LICENSE). The Inter font in `fonts` is under the SIL Open Font License, and the icons in `icons/ui.svg` are from [Lucide](https://lucide.dev/license), under the ISC licence.
