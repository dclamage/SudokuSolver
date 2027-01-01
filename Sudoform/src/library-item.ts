export interface Credit {
  id: string;
  revision: number;
  name: string;
  creator: string;
}

const validText = (s: string, limit: number) => typeof s === "string" && s.trim() !== "" && s.length <= limit;
export function credit(d: Credit): Credit {
  if (
    !d ||
    typeof d.id !== "string" ||
    !/^[\w.-]{1,90}$/.test(d.id) ||
    !Number.isSafeInteger(d.revision) ||
    d.revision < 1 ||
    !validText(d.name, 60) ||
    !validText(d.creator, 60)
  )
    throw Error("Use a name, creator and valid revision.");
  return { id: d.id, revision: d.revision, name: d.name.trim(), creator: d.creator.trim() };
}

// Rule packs predate author credit. Keep their original name and ID limits.
export interface RuleCredit {
  id: string;
  revision: number;
  name: string;
  creator?: string;
}
export interface RuleOrigin extends RuleCredit {
  source?: RuleCredit;
}
function validRuleCredit(d: RuleCredit) {
  return (
    !!d &&
    typeof d.id === "string" &&
    /^[a-zA-Z0-9_-]{1,80}$/.test(d.id) &&
    Number.isSafeInteger(d.revision) &&
    d.revision >= 1 &&
    validText(d.name, 80) &&
    (d.creator === undefined || validText(d.creator, 60))
  );
}
export function validOrigin(d: RuleOrigin) {
  return (
    validRuleCredit(d) && (d.source === undefined || (validRuleCredit(d.source) && d.source.id !== d.id))
  );
}
export function ruleCredit(d: RuleCredit): RuleCredit {
  const { id, revision, name, creator } = d;
  return { id, revision, name, ...(creator !== undefined ? { creator } : {}) };
}
export const itemKey = (d: Pick<Credit, "id" | "revision">) => d.id + "@" + d.revision;
export const newId = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
