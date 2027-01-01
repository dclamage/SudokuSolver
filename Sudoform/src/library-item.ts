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

export const itemKey = (d: Credit) => d.id + "@" + d.revision;
export const newId = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
