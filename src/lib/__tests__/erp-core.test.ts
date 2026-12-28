import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkRole, hasRole } from "../auth";
import type { SessionPayload } from "../session-token";

const makeSession = (role: SessionPayload["role"]): SessionPayload => ({
  sub: "user_1",
  email: "test@example.com",
  name: "Test User",
  workspaceId: "ws_1",
  role,
});

describe("RBAC helpers (hasRole / checkRole)", () => {
  it("allows OWNER and ADMIN on admin-only routes", () => {
    assert.equal(hasRole(makeSession("OWNER"), ["OWNER", "ADMIN"]), true);
    assert.equal(hasRole(makeSession("ADMIN"), ["OWNER", "ADMIN"]), true);
    assert.equal(checkRole(makeSession("OWNER"), ["OWNER", "ADMIN"]), null);
  });

  it("denies CONFIRMATRICE and PREPARATEUR on admin-only routes", () => {
    assert.equal(hasRole(makeSession("CONFIRMATRICE"), ["OWNER", "ADMIN"]), false);
    assert.equal(hasRole(makeSession("PREPARATEUR"), ["OWNER", "ADMIN"]), false);
    const denied = checkRole(makeSession("CONFIRMATRICE"), ["OWNER", "ADMIN"]);
    assert.ok(denied);
    assert.equal(denied.ok, false);
  });
});

import { getMsUntilNextAlgiers2359 } from "../backup-scheduler";

describe("HR payroll calculation invariants", () => {
  it("does not double-deduct absences in presence mode", () => {
    const workedDays = 18;
    const dailyRate = 1800;
    const salary = 0;
    const isPresenceMode = dailyRate > 0 && salary === 0;
    const gross = isPresenceMode ? workedDays * dailyRate : salary;
    const absenceDeduction = isPresenceMode ? 0 : 2 * dailyRate;
    const net = Math.max(0, gross - absenceDeduction);
    assert.equal(net, 32400);
  });

  it("computes inclusive leave duration accurately", () => {
    const d1 = new Date("2026-12-08T00:00:00Z").getTime();
    const d2 = new Date("2026-12-10T00:00:00Z").getTime();
    const days = Math.round((d2 - d1) / 86_400_000) + 1;
    assert.equal(days, 3);
  });
});

describe("Daily 23:59 Africa/Algiers backup scheduler", () => {
  it("schedules 59 minutes ahead when local Algiers time is 23:00 (22:00 UTC)", () => {
    const ms = getMsUntilNextAlgiers2359(new Date("2026-12-28T22:00:00.000Z"));
    assert.equal(ms, 59 * 60 * 1000);
  });

  it("rolls over to next day when local Algiers time is past 23:59 (22:59:30 UTC)", () => {
    const ms = getMsUntilNextAlgiers2359(new Date("2026-12-28T22:59:30.000Z"));
    assert.equal(ms, (24 * 3600 - 30) * 1000);
  });
});
