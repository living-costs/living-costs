# Living Costs

This app works out what your living costs look like in a typical month. You import CSV statements from your bank and credit card accounts. The app groups repeating transactions, you categorise them, and it builds a monthly budget from what you actually spent.

Everything happens in your browser. The app has no server and no account, and your statements are never uploaded.

## Using it

1. **Download CSV statements** from each bank, savings and credit card account, ideally covering the last 12 months.
2. **Import them** on the **Accounts** screen. You can add several files for one account at once, and it remembers each account's column layout for next time. If a bank changes its layout, choose the same account and then **Update columns**. **Months covered** shows any gaps. A dot on the Accounts button means a new statement should be ready to import.
3. **Confirm transfers** between your own accounts on the **Transfers** screen, so they don't count as spending. If you repay a card whose statements you don't import, add it there too, and its repayments count as spending.
4. **Categorise** your spending. The app groups matching payments into buckets and shows the biggest first. It suggests categories for merchants it recognises, but only applies one when you accept it. Stop when the percentage looks good enough.
5. **Read your Typical month**: income, regular spending and what remains. You can choose which months it uses, compare one month against it, open a category to see what is behind it, and copy your regular spending into a spreadsheet.
6. **Save a backup** on the **Backup** screen. It holds everything, including your transactions, so restoring it in another browser needs no re-import. A dot on the Backup button means there are changes you haven't backed up.

Come back when you have new statements: import them, and the app remembers how you categorised the same payments before. The **Buckets**, **Transactions** and **Categories** screens let you search, correct and reorganise at any time.

## Disclaimer and Terms of Use

**For informational and educational purposes only.**
This app is a budgeting tool. Its figures are estimates based on the statements
you import and the choices you make. They are not financial, investment, tax,
accounting, or legal advice, and nothing in this project is a recommendation
to take any particular course of action. Consult a qualified professional
before making financial decisions.

**No warranty.**
This software is provided "AS IS" and "AS AVAILABLE," without warranty of
any kind, express or implied, including but not limited to warranties of
accuracy, completeness, reliability, merchantability, fitness for a
particular purpose, and non-infringement. Calculations may contain errors or
rely on simplified assumptions. You are responsible for verifying any result
before relying on it.

**Limitation of liability.**
To the maximum extent permitted by applicable law, the authors and
contributors are not liable for any claim, damages, or losses (including
direct, indirect, incidental, special, consequential, or financial losses)
arising from the use of, or inability to use, this software or its outputs,
whether in contract, tort, or otherwise.

**Your responsibility.**
You use this software at your own risk. If you self-host or modify it, you
are responsible for your own deployment, its accuracy, and compliance with
the laws that apply to you.

**Privacy.**
This app runs entirely in your browser. Your statements and everything derived
from them are stored only in this browser's local storage, and are never sent
to or stored on any server. A backup is a plain, unencrypted JSON file that
you save yourself. It can include dates, amounts, transaction descriptions
and account details, so keep it somewhere private.

**License.**
Copyright (C) 2026 Oliver Gorwits.
This software is released under the AGPL 3.0 License.
See the [LICENSE](LICENSE) file. The license's warranty disclaimer and
limitation of liability apply in addition to this notice.

**Changes.**
These terms may be updated at any time. Continued use of the app constitutes
acceptance of the current terms.

## How it's built

- **Plain web platform.** The app is static HTML, CSS and JavaScript modules, with no framework, build step or runtime dependencies. The files in `src/` are the files the browser runs. Types are JSDoc comments, checked by TypeScript.
- **Data stays in the browser.** It is stored in IndexedDB and loaded into memory at startup, which keeps the screens fast. Each change is saved in a single transaction before the screen updates.
- **Upgrades are automatic.** Stored data and backup files share one version number and one upgrade path. The result is validated before anything is written, and tests restore a saved example backup from every data version since 2.
- **Privacy is enforced.** A Content Security Policy blocks network connections from scripts, and a source check rejects network code and unsafe HTML. Browser tests confirm that the app makes no requests after loading and works offline.
- **Accessibility is tested.** The target is WCAG 2.2 AA. Browser tests run axe on every screen in light and dark themes, and check focus outlines, target sizes and layout at 320px wide.
- **Every change is checked.** Unit tests cover the logic, and Playwright tests cover the main journeys in Chromium. A version is only published once all the checks have passed on exactly those files.

## Development

The development tools (Playwright, axe and TypeScript for type checking) are only used for testing and never ship.

```sh
npm ci --ignore-scripts
npx playwright install chromium
npm run check    # banned-pattern scan, unit tests, type check, browser tests
npm run serve    # http://localhost:4173/
npm run categories   # Categories Editor for src/default-categories.js, http://localhost:4180/
```

`CLAUDE.md` holds the project rules, including the privacy and security rules every change must follow. Test fixtures in `tests/fixtures/` are made up. Never commit real statements or backups.

## Credits

The favicon is adapted from the "money with wings" emoji in [Noto Emoji](https://github.com/googlefonts/noto-emoji) by Google, used under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
