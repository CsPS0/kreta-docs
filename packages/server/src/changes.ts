import { practiceError } from "./answer.ts";

const MAX_ROOMS = 200;

export type TempFile = {
  id: string;
  name: string;
  bytes: Uint8Array;
  contentType: string;
};

export type SentAttachment = {
  id: number;
  name: string;
};

export type SentMessage = {
  id: number;
  date: string;
  time: string;
  sender: string;
  senderTitle: string;
  recipients: Array<{ azonosito: number; kretaAzonosito: number; nev: string }>;
  subject: string;
  body: string;
  attachments: SentAttachment[];
};

export type Changes = {
  readState: Map<number, boolean>;
  trashed: Map<number, boolean>;
  deletedIds: Set<number>;
  sentMessages: SentMessage[];
  tempFiles: Map<string, TempFile>;
  attachmentFiles: Map<number, TempFile>;
  solvedHomework: Map<string, boolean>;
  contact?: { email?: string; phone?: string };
  bankAccount?: string | null;
  bookedSlots: Map<string, boolean>;
  nextMessageId: number;
  nextAttachmentId: number;
};

export function createEmptyChanges(): Changes {
  return {
    readState: new Map(),
    trashed: new Map(),
    deletedIds: new Set(),
    sentMessages: [],
    tempFiles: new Map(),
    attachmentFiles: new Map(),
    solvedHomework: new Map(),
    bookedSlots: new Map(),
    nextMessageId: 90001,
    nextAttachmentId: 95001,
  };
}

export type ChangesStore = {
  changesOf: (room: string, account: string) => Changes;
  resetChanges: (room?: string) => void;
  roomCount: () => number;
};

/** Creates an isolated room/account change store with a 200-room LRU/FIFO eviction cap. */
export function createChangesStore(): ChangesStore {
  const rooms = new Map<string, Map<string, Changes>>();

  function changesOf(room: string, account: string): Changes {
    let byAccount = rooms.get(room);
    if (!byAccount) {
      if (rooms.size >= MAX_ROOMS) {
        const oldest = rooms.keys().next().value;
        if (oldest !== undefined) rooms.delete(oldest);
      }
      byAccount = new Map();
      rooms.set(room, byAccount);
    }
    let ch = byAccount.get(account);
    if (!ch) {
      ch = createEmptyChanges();
      byAccount.set(account, ch);
    }
    return ch;
  }

  function resetChanges(room?: string): void {
    if (room !== undefined) {
      rooms.delete(room);
    } else {
      rooms.clear();
    }
  }

  return {
    changesOf,
    resetChanges,
    roomCount: () => rooms.size,
  };
}

const defaultStore = createChangesStore();

/** Returns the mutable change state for a room and account in the default store. */
export function changesOf(room: string, account: string): Changes {
  return defaultStore.changesOf(room, account);
}

/** Restores initial state for the given room, or all rooms if omitted. */
export function resetChanges(room?: string): void {
  defaultStore.resetChanges(room);
}

/** Reads and validates a JSON object body without echoing user values in error responses. */
export async function readJsonBody(
  request: Request,
): Promise<{ data: Record<string, unknown> } | { error: Response }> {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { error: practiceError(400, "ervenytelen-torzs", "A kérés törzse nem olvasható.") };
  }
  if (!raw.trim()) {
    return { error: practiceError(400, "ervenytelen-torzs", "A kérés törzse üres.") };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: practiceError(400, "ervenytelen-torzs", "A kérés törzse nem érvényes JSON.") };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: practiceError(400, "ervenytelen-torzs", "A kérés törzse JSON-objektum kell legyen.") };
  }
  return { data: parsed as Record<string, unknown> };
}
