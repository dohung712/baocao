const GROUP = /^C[0-9a-f]{32}$/i;
export const validGroupId = value => typeof value === "string" && GROUP.test(value);

export function pickerEvent(event, picker, now = Date.now()) {
  if (!picker || picker.expires <= now || !["join", "leave"].includes(event?.type)) return null;
  if (event.source?.type !== "group" || !validGroupId(event.source.groupId)) return null;
  const stamp = event.timestamp;
  if (!Number.isFinite(stamp) || stamp < picker.started || stamp >= picker.expires || stamp > now + 300000) return null;
  return { group: event.source.groupId, at: new Date(stamp).toISOString(), present: event.type === "join" };
}

export function withLinkedGroup(config, group) {
  return { ...config, group, pair: null, enabled: config.group === group && config.enabled === true };
}
