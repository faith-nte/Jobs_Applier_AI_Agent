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
