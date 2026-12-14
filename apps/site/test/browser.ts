/**
 * The little of a browser that React needs to run a component for real: a tree of nodes, events, the address
 * and its history. Layout, styles and HTML parsing are not there. Bun runs all test files in one process, so
 * openBrowser() puts its globals in place and the function it returns takes them away again.
 */
type Listener = (event: FakeEvent) => void;

class FakeEvent {
  defaultPrevented = false;
  cancelBubble = false;
  timeStamp = 0;
  constructor(readonly type: string, readonly target: FakeNode, readonly bubbles = true) {}
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.cancelBubble = true; }
}

class Target {
  private listeners: { type: string; listener: Listener; capture: boolean }[] = [];
  addEventListener(type: string, listener: Listener, options?: boolean | { capture?: boolean }) {
    this.listeners.push({ type, listener, capture: typeof options === "object" ? options.capture === true : options === true });
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.listener !== listener);
  }
  hear(event: FakeEvent, capture: boolean) {
    for (const l of [...this.listeners]) if (l.type === event.type && l.capture === capture) l.listener(event);
  }
}

export class FakeNode extends Target {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  attributes = new Map<string, string>();
  style = { setProperty() {} };
  namespaceURI = "http://www.w3.org/1999/xhtml";
  value = "";
  checked = false;
  selected = false;
  multiple = false;
  defaultValue = "";
  defaultChecked = false;
  defaultSelected = false;
  name = "";
  type = "";
  constructor(readonly nodeType: number, readonly nodeName: string, readonly ownerDocument: FakeDocument | null, public nodeValue = "") { super(); }
  get tagName() { return this.nodeName; }
  get localName() { return this.nodeName.toLowerCase(); }
  get firstChild(): FakeNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): FakeNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): FakeNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get options() { return this.all("option"); }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(text: string) {
    this.childNodes = [];
    if (text !== "") this.appendChild(new FakeNode(3, "#text", this.ownerDocument, text));
  }
  get data() { return this.nodeValue; }
  set data(text: string) { this.nodeValue = text; }
  insertBefore(child: FakeNode, before: FakeNode | null) {
    child.parentNode?.removeChild(child);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child);
    child.parentNode = this;
    return child;
  }
  appendChild(child: FakeNode) { return this.insertBefore(child, null); }
  removeChild(child: FakeNode) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  contains(node: FakeNode | null): boolean { return node !== null && (node === this || this.contains(node.parentNode)); }
  setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  hasAttribute(name: string) { return this.attributes.has(name); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }

  /** Every element with this tag name below the node. */
  all(tag: string): FakeNode[] {
    return this.childNodes.flatMap((c) => [...(c.localName === tag ? [c] : []), ...c.all(tag)]);
  }
  private withParents(): FakeNode[] { return [this, ...(this.parentNode?.withParents() ?? [])]; }
  /** Lets an event happen here, as a browser would: down the tree to this node and up again. */
  fire(type: string) {
    const event = new FakeEvent(type, this);
    const path = this.withParents();
    for (const node of path.toReversed()) node.hear(event, true);
    for (const node of path) if (!event.cancelBubble) node.hear(event, false);
    return event;
  }
}

class FakeDocument extends FakeNode {
  activeElement: FakeNode | null = null;
  readonly documentElement: FakeNode;
  readonly body: FakeNode;
  defaultView: unknown = null;
  /** React looks for this when it loads, to know that the browser has input events. */
  oninput = null;
  constructor() {
    super(9, "#document", null);
    this.documentElement = this.appendChild(this.createElement("html"));
    this.body = this.documentElement.appendChild(this.createElement("body"));
    this.activeElement = this.body;
  }
  createElement(tag: string) { return new FakeNode(1, tag.toUpperCase(), this); }
  createElementNS(_: string, tag: string) { return this.createElement(tag); }
  createTextNode(text: string) { return new FakeNode(3, "#text", this, text); }
  createComment(text: string) { return new FakeNode(8, "#comment", this, text); }
}

export function openBrowser(address: string) {
  const window = new Target();
  const document = new FakeDocument();
  document.defaultView = window;
  const location = { pathname: "", search: "" };
  const entries = [address];
  /** Set to true, the browser refuses every change of the address. */
  const limits = { refuses: false };
  const show = () => {
    const url = new URL(entries.at(-1)!, "https://site.example");
    Object.assign(location, { pathname: url.pathname, search: url.search });
  };
  show();
  const history = {
    replaceState(_state: unknown, _title: string, url: string) {
      if (limits.refuses) throw new Error("too many calls");
      entries[entries.length - 1] = url;
      show();
    },
  };

  const globals: Record<string, unknown> = {
    window, document, location, history, IS_REACT_ACT_ENVIRONMENT: true, HTMLIFrameElement: class {},
    addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window),
  };
  Object.assign(window, { document, location, history, HTMLIFrameElement: globals.HTMLIFrameElement });
  const before = Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  for (const [name, value] of Object.entries(globals))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

  return {
    document,
    location,
    limits,
    /** What a link of the menu does to the address. The router tells its own hooks; that is up to the test. */
    push(url: string) { entries.push(url); show(); },
    /** The Back button. */
    back() {
      entries.pop();
      show();
      window.hear(new FakeEvent("popstate", document), false);
    },
    close() {
      for (const [name, descriptor] of before) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    },
  };
}
