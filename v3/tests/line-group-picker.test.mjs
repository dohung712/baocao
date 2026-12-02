import assert from "node:assert/strict";
import { pickerEvent, withLinkedGroup } from "../../supabase/functions/super351/line-group-picker.mjs";

const now = Date.parse("2026-12-03T08:00:00Z");
const group = "C" + "ab".repeat(16), other = "C" + "cd".repeat(16);
const picker = { started: now - 1000, expires: now + 1000 };
const event = { timestamp: now, type: "join", source: { type: "group", groupId: group } };
assert.deepEqual(pickerEvent(event, picker, now), { group, at: new Date(now).toISOString(), present: true });
assert.equal(pickerEvent({ ...event, type: "leave" }, picker, now).present, false);
assert.equal(pickerEvent({ ...event, type: "message" }, picker, now), null);
assert.equal(pickerEvent({ ...event, timestamp: now - 2000 }, picker, now), null);
assert.equal(pickerEvent(event, picker, now + 2000), null);
assert.equal(pickerEvent({ ...event, source: { type: "room", groupId: group } }, picker, now), null);
const current = { group, enabled: true, time: "22:30", pair: { code: "mock" } };
assert.deepEqual(withLinkedGroup(current, group), { group, enabled: true, time: "22:30", pair: null });
assert.deepEqual(withLinkedGroup(current, other), { group: other, enabled: false, time: "22:30", pair: null });
console.log("LINE group picker event checks OK");
