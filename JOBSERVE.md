# JobServe on Ubuntu

Run from the checkout with Google Chrome installed. The JobServe adapter uses AIHawk's SQLite Store. It does not call a model or send the PDF to an AI provider.

    uv venv --python 3.14
    uv pip install -e '.[jobserve]' pytest
    mkdir -m 700 -p .aihawk

Create .aihawk/local.json with keys search (JobServe Classic View saved search URL with shid), cv (existing PDF path), stored_cv (exact JobServe CV name before the date), and history (CSV path with Reference,URL,Status headers). File paths are relative to .aihawk. Keep these files private. Run one session at a time.

    ./jobserve history
    ./jobserve scan
    ./jobserve review

Scan reads the loaded search page into .aihawk/jobs.csv. Review opens listings for manual selection, optionally opens their forms and leaves submission to you. To review one result, use ./jobserve review followed by its reference. Complete any sign-in and human checks directly in Chrome. Review the attachment and prefilled letter before submitting. RECEIVED records a confirmed receipt. SKIP releases an untouched listing. Any other answer keeps a form blocked as unconfirmed. The tracker prevents duplicates by reference, not across separate adverts for the same role.

The separate upstream interface is .venv/bin/aihawk. It has its own search, network services and paid model setup. Use ./jobserve to stay on the saved search.
