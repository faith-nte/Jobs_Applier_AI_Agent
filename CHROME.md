# Scan jobs from your existing Chrome tab

On Linux with Google Chrome, use the project checkout with its editable install and initialised JobServe history. Run `.venv/bin/python install_scan.py` once per checkout. This registers a local native messaging host, restricted to the unpacked extension's ID. Repeat after moving the checkout. Close old sessions before moving it.

1. In your ordinary signed-in Chrome window, open `chrome://extensions`, turn on Developer mode, choose Load unpacked and select the chrome-scan folder printed by the installer.
2. Pin **AIHawk · Scan jobs** in the extensions menu. Open your filtered LinkedIn Jobs results or JobServe UK Classic View.
3. Open the extension and click **Scan jobs**. Leave the popup open until the counts appear. Scroll or change pages, then scan again for jobs that the site loads later. Up to 200 distinct job links are read per click. Results use the filters on the current page.
4. Open any role from the popup. The list includes existing reviewable roles. Repeat scans do not add a second record with the same reference. The store blocks submitted and unconfirmed references. LinkedIn cards explicitly marked Applied are skipped for the current scan. Roles reposted under new IDs can still appear.

The isolated scan reads rendered listing links and titles on demand. It passes canonical URLs, titles and an applied flag to the local receiver. It does not read cookies, submit applications, send CVs or run the model. The SQLite file is .aihawk/data/jobs.db. Profiles, CVs and data belong outside version control. Close the popup and reopen it if you switch tabs.

To uninstall, remove the extension in Chrome and remove only the local.aihawk.scan.json file from ~/.config/google-chrome/NativeMessagingHosts. The job database is separate.

### LinkedIn results with only one readable link

In version 1.3.0, open **Collect as I browse** on a LinkedIn search. Select job titles in that tab, waiting for the counter to update each time. The collector watches the selected job ID and heading for up to ten minutes. It does not click, apply or navigate. Click the badge to pause or resume. Open the extension and choose **Finish and save** before refreshing, leaving the tab or timing out. Until then the collected entries are only in the tab's memory. Review the titles after saving. JobServe still uses the original one-click flow.

### LinkedIn Easy Apply

Reload the unpacked extension and refresh any previously open LinkedIn jobs tabs. If Chrome requests site access, the helper runs only on https://www.linkedin.com/jobs/* in the top frame. Open a role from **Saved jobs** and check the AIHawk panel for an existing submission. LinkedIn's own Applied indicator can also trigger a warning. This does not prevent a manual application.

Open **Easy Apply · CV & approved answers** from the popup. The master PDF comes from the cv setting in .aihawk/local.json. The current receiver supports PDFs up to 2 MiB. Approved answers are stored in .aihawk/approved.json as owner-only plaintext. Use only routine, reusable values. Avoid storing credentials, government IDs or one-time codes.

Open LinkedIn Easy Apply yourself. Use **Fill approved fields** for each step. The helper can select a same-name stored CV or attach the master PDF to a recognised blank résumé upload. LinkedIn may upload the attachment as soon as it is selected. Verify the selected PDF, especially if multiple versions share a name. Check any existing answers. Only matching empty supported controls are filled. Questions without a match, custom widgets, cover letters and legal checkboxes remain manual.

You control navigation and submission. A trusted Submit application click arms receipt detection for the current job for 90 seconds. Stay in the same tab until you see confirmation. The tracker records an English receipt it recognises in that job's context. A missed receipt or external application may require manual verification. Check LinkedIn before retrying. A new LinkedIn posting ID can represent a reposted role.

**Application history** reads confirmed records from the local tracker. The extension stores title, company when available, time, job link, status and a short evidence label. It does not store screenshots or full application text. JobServe imports without a confirmed date show “Submission date unavailable”.

### Manual scans and UK posting dates (1.6.0)

Reload the extension once in chrome://extensions and refresh open search tabs. Scan results yourself on LinkedIn Jobs, Indeed UK (/jobs) and JobServe UK Classic. No search or submission is scheduled. The extension saves listings locally but only shows today's eligible results in the popup and the default review list. The date changes at midnight in Europe/London. The previous 24 hours can include yesterday's roles.

A rescan can add a missing date to an existing reference. Publication dates are taken from listing timestamps, explicit posting labels and unambiguous relative ages. A relative age that could straddle midnight, missing dates and explicit reposts are left out of today's results. Date unknown and All saved jobs remain available for audit. The LinkedIn form helper stays hidden for roles without today's posting evidence. Application history still records detected receipts.

After submitting manually, select Mark applied in the saved list and confirm. This only changes the local record. A repeated scan will not reopen a submitted reference. The recorded time is the time you marked the job. The history view is separate from the review queue. The extension cannot prevent applications submitted independently on an employer's site.

### One click removes a role from review (1.7.0)

Opening a listing from an extension scan or Saved jobs moves its ID into Opened. Clicking twice or scanning again does not bring it back. The saved total covers all dates, while the filtered count covers the current selection. The listing opens normally in a new tab. Opening a role does not constitute submission. In Opened select Restore to undo a mistaken click, or Mark applied after applying manually. Confirmed applications stay in history. Older static HTML exports and links opened independently of the tracker do not generate click events in the extension.

### Easy Apply only (1.8.0)

This checkout's extension now limits the review queue to LinkedIn listings with an Easy Apply badge or matching application control. The popup also requires today's UK publication evidence. The date selector can show older verified Easy Apply listings. Previous scans did not capture the badge; rescan matching listings manually to verify them and refresh the posting date. A reference without badge evidence is excluded. Previously opened or submitted references remain outside the queue. A job showing an external application control loses eligibility. JobServe and Indeed roles are excluded while this preference is active. No searches or applications run automatically.

### Click tracking and clean imports (1.9.0)

Opening a job link in the extension popup or Saved jobs sets its local status to applied and removes it from the queue. The history view distinguishes Applied by click from actual submissions. Restore undoes a mistaken click. Confirm submission upgrades the same record after a manual application, and a matching LinkedIn receipt can also upgrade it. Reopening a link in history never adds a second application. This does not submit a form.

The native receiver rejects new scan records without an explicit LinkedIn Easy Apply badge or matched Easy Apply control. External and previously applied signals override positive evidence. Today's UK filter still determines which verified records appear by default. New confirmation messages require a tracked Easy Apply reference. CV and approved answers are stored separately from the job database.
