# Kestrel Command

Kestrel's internal sales platform. Trellus dials and logs every call into HubSpot; Kestrel Command pulls those calls in every 10 minutes and runs the business around them:

- **Command**: today's numbers, what needs attention, leaderboard and charts for each role
- **Calls**: every call with its outcome, the Trellus summary and the recording; leads score calls for coaching
- **Bookings**: qualified calls booked for clients, the six-point quality check, client accept or reject, show or no-show
- **Clients**: pilot and monthly plans, setters on each client, targets, scripts and paperwork
- **Campaigns**: email sequences built from HubSpot lists, with UK business email rules applied and an opt-out link for each person
- **Team, Earnings, Money, Reports, Compliance, Pipeline, Playbook, Admin**

Everyone signs in with their own account. What they can see and do depends on their role (rep, team leader, manager, admin), and the database enforces it, not just the screens.

Nothing in this repository is secret. Keys live in GitHub secrets and in Supabase.

---

## What you need

| Service | What it's for | Cost |
|---|---|---|
| GitHub | Holds the code and hosts the website | Free with a public repository. A private one needs GitHub Pro (about $4 a month) to use Pages |
| Supabase | Database, sign-ins and the server functions | Free to start. Move to Pro ($25 a month) before real client data goes in: free projects pause after a week without use and have no daily backups |
| HubSpot | Where Trellus logs calls; contacts, lists and deals | Whatever plan you already use |
| Trellus | The dialler in each rep's Chrome | Per seat |

---

## Set it up (about 30 minutes, once)

### 1. Create the Supabase project

1. Sign up at supabase.com and click **New project**.
2. Name it `kestrel`, choose the **London (eu-west-2)** region so data stays in the UK, and save the database password somewhere safe.
3. When it's ready, copy the **project reference** from the address bar: `supabase.com/dashboard/project/`**`abcdefghijklmnop`**.
4. Go to **Account › Access tokens** (supabase.com/dashboard/account/tokens), create a token called `GitHub deploy` and copy it.

### 2. Create the GitHub repository

1. Create a new repository called `kestrel-command` and push this code to its `main` branch.
2. In the repository, open **Settings › Secrets and variables › Actions** and add three **secrets**:
   - `SUPABASE_ACCESS_TOKEN`: the token from step 1.4
   - `SUPABASE_PROJECT_REF`: the reference from step 1.3
   - `KESTREL_SETUP_CODE`: a long phrase you make up. You'll type it once to create your own account
3. Open **Settings › Pages** and set **Source** to **GitHub Actions**.
4. Optional: if you'll use your own address (for example `command.kestrel.co.uk`), add a **variable** (not a secret) called `SITE_URL` with that address and set the custom domain in Settings › Pages.

### 3. Deploy

Open the **Actions** tab, choose **Deploy**, and click **Run workflow** (it also runs on every push to `main`). It takes about three minutes. It:

- creates the database tables, security rules and reports
- turns off public sign-ups, so only people you invite can get in
- deploys the server functions and schedules the HubSpot sync (every 10 minutes) and the 48-hour auto-accept
- publishes the website

The address is at the end of the log, usually `https://<your-github-name>.github.io/kestrel-command/`.

### 4. Create your account

Open the site. The first time, it asks for the setup code from step 2.2, your name, email and a password (at least 10 characters). That makes you the owner with full admin access. The setup screen disappears once you've done it.

### 5. Connect HubSpot

1. In HubSpot, go to **Development › Keys › Service keys** and click **Create service key**.
2. Name it `Kestrel Command` and add these scopes:
   `crm.objects.contacts.read`, `crm.objects.companies.read`, `crm.objects.deals.read`, `crm.objects.owners.read`, `crm.lists.read`
3. Create it, click **Show** and copy the key.
4. In Kestrel Command, open **Admin › Integrations**, paste it and click **Test and save**. The first sync pulls the last 60 days of calls.
5. Under **Who is who in HubSpot**, check each person is linked to their HubSpot user. Matching emails link on their own.
6. Under **Call outcomes**, click **Load outcomes from HubSpot** and check each one counts the right way (no answer, conversation, interested, meeting booked, do not call, and so on). Save.

The key is read-only. Kestrel Command never changes anything in HubSpot.

### 6. Set up Trellus

For each rep:

1. Install the Trellus Chrome extension and sign in.
2. Connect it to HubSpot with the rep's **own** HubSpot user, so calls count for the right person.
3. Make sure Trellus logs the call outcome, the AI summary and the recording link to HubSpot.
4. Add a **Do not call** outcome. Numbers given that outcome go on the do-not-contact list automatically.

### 7. Invite the team

**Admin › Accounts › Invite a person**. Pick their role and team leader, then copy the sign-in link and send it to them privately (WhatsApp, text or email). The link works once and lasts 24 hours; they use it to set their own password. If it expires, open their account and click **Create a sign-in link**.

To remove someone, open their account and click **Switch account off**. Their history stays.

To change someone's sign-in email, open their account and click **Change sign-in email**. To change your own, click your name at the top and choose **Change my sign-in email** (it asks for your current password).

### 8. Settings worth checking

**Admin › Settings**: prices, setter pay, targets, how long clients have to reject a call (default 48 hours), VAT warning level and the email footer.

**Admin › Clearance**: what each role can see and do. Admin always has everything.

---

## Email campaigns

Write a sequence in **Campaigns**, pick a HubSpot list and click **Build audience**. Each person is checked against UK rules for emailing businesses without consent:

- only limited companies, LLPs and PLCs (not sole traders or partnerships)
- no personal addresses (Gmail, Hotmail and the like)
- nobody on the do-not-contact list

Everyone who passes gets their own opt-out link. Opting out adds them to the do-not-contact list straight away.

Sending isn't switched on yet. Until you choose how to send (Instantly, your own inboxes or HubSpot sequences), use **Export CSV**, which includes each person's opt-out link.

---

## Compliance

- Record each TPS/CTPS screening under **Compliance**. A list is flagged after 28 days.
- **Admin › Data** exports everything as JSON or CSV, for backups or a subject access request.
- Accept Supabase's Data Processing Addendum in the Supabase dashboard (Organisation › Legal documents).

---

## Making changes

The website is plain HTML, CSS and JavaScript in `web-src/`. Push to `main` and the Deploy workflow bundles it into `web/app.js` and redeploys. To try it locally, run `./build.sh`.

```
supabase/migrations/   database tables, security rules, reports (applied in order, once each)
supabase/functions/    server functions: admin (accounts), hubspot (sync, lists, audiences), unsubscribe
supabase/platform/     scheduled jobs
web-src/               front-end source
web/                   the published site (app.js and vendor/ are built by the Deploy workflow)
scripts/deploy.sh      what the Deploy workflow runs
tests/                 database security tests, server function tests, browser tests
```

Never edit a migration that has already run. Add a new numbered file instead.

### Tests

- `tests/rls.test.js`: 66 checks that each role can only see and do what it should (needs a local Postgres 16)
- `tests/functions_test.ts`: HubSpot sync, email rules and opt-out links against a fake HubSpot (`deno test`)
- `tests/web/ui.test.js`: every screen for each role at laptop and phone sizes, using made-up data (Playwright)
