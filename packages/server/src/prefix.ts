export class PrefixError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PrefixError";
  }
}

export type Prefixes = {
  path: string;
  base: string;
  situation?: string;
  time?: string;
  room?: string;
};

const PREFIX_STEP = /^\/(_helyzet|_ido|_terem)(?:\/([^/]*))?(.*)$/;
const ROOM_NAME = /^[A-Za-z0-9-]{1,40}$/;

/** Strips leading /_helyzet, /_ido, and /_terem prefixes in any order, each at most once. */
export function readPrefixes(inputPath: string): Prefixes {
  let rest = inputPath.startsWith("/") ? inputPath : `/${inputPath}`;
  let base = "";
  let situation: string | undefined;
  let time: string | undefined;
  let room: string | undefined;

  while (true) {
    const match = PREFIX_STEP.exec(rest);
    if (!match) break;

    const [, key, value, tail] = match;
    if (value === undefined || value === "") {
      throw new PrefixError(400, "ervenytelen-elotag", `Hiányzik a(z) /${key} előtag értéke.`);
    }

    if (key === "_helyzet") {
      if (situation !== undefined) {
        throw new PrefixError(400, "ervenytelen-elotag", "A /_helyzet előtag legfeljebb egyszer szerepelhet.");
      }
      situation = value;
    } else if (key === "_ido") {
      if (time !== undefined) {
        throw new PrefixError(400, "ervenytelen-elotag", "A /_ido előtag legfeljebb egyszer szerepelhet.");
      }
      time = value;
    } else if (key === "_terem") {
      if (room !== undefined) {
        throw new PrefixError(400, "ervenytelen-elotag", "A /_terem előtag legfeljebb egyszer szerepelhet.");
      }
      if (!ROOM_NAME.test(value)) {
        throw new PrefixError(400, "ervenytelen-elotag", "A terem neve 1-40 betű, szám vagy kötőjel lehet.");
      }
      room = value;
    }

    base += `/${key}/${value}`;
    rest = tail === undefined || tail === "" ? "/" : tail;
  }

  const out: Prefixes = { path: rest, base };
  if (situation !== undefined) out.situation = situation;
  if (time !== undefined) out.time = time;
  if (room !== undefined) out.room = room;
  return out;
}
