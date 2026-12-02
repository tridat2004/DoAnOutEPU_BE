# Demo dataset

Seeded locally on 2026-12-02 after a verified pg_dump backup. 17 accounts (5 role accounts + 12 specialists), 4 projects, 40 tasks with confirmed catalog skills and weekday schedules. All content is synthetic. No external email or AI calls are needed by seed.

Projects: SHOP Commerce Platform; CRM Customer Support CRM; DATA Operations Analytics; PORTAL Employee Service Portal.

Sign in as manager@example.com or project.admin@example.com. Default demo password: Seed123! (SEED_DEFAULT_PASSWORD overrides this when configured). System administrator: system.admin@example.com. Employees: an@demo.example.com, binh@demo.example.com, chi@demo.example.com, dung@demo.example.com, ha@demo.example.com, huy@demo.example.com, lan@demo.example.com, minh@demo.example.com, ngoc@demo.example.com, phuc@demo.example.com, trang@demo.example.com, khoa@demo.example.com.

Demo flow:
1. Open SHOP and CRM. Nguyen Minh An has 35 remaining hours in each project during the same next Monday-Friday window: 70h against 40h capacity, 30h overload.
2. Tran Quoc Binh has matching backend skills and only 8h scheduled in that window.
3. Open PORTAL > Members > Add member. Suggestions use requirements from its 10 unassigned tasks. Select and add a candidate; this does not automatically assign tasks.
4. Open a PORTAL task, review required skills, suggest assignees, and check capacity. A known overload requires explicit confirmation.
5. Summary shows capacity across projects; task details show start/due/estimated/remaining hours. CRM and DATA have overdue examples. Completed tasks have zero remaining hours.
6. New-member invitations allow CV import and skill review. AI calls still require a working provider configuration; SMTP is required to deliver invites.

Dates are generated relative to the seed date; the current scheduled work week is 2026-12-07 through 2026-12-11. Never treat the demo profiles or skills as real employee evidence.

Commands (backend directory):
- `npm run seed:scenario`: adds scenario to a database after core seed with SHOP project; refuses to overwrite an existing PORTAL scenario.
- `npm run seed:demo:reset -- --confirm-local-reset`: DELETES local application data after creating and validating a backup; applies migrations, core seed and scenario seed. Refuses production, remote hosts and system databases. Requires pg_dump/pg_restore (PostgreSQL 16 Windows default path, override PG_DUMP_PATH if needed).
- `$env:RUN_SEED_INTEGRATION='1'; node --require ts-node/register --test test/seed-scenario.integration.test.cjs`: validates migrations and seed on a disposable database.

Recovery copies are under `.local-backups/` and excluded from Git. Log out and back in after reset; previous account IDs and sessions no longer refer to current accounts.
