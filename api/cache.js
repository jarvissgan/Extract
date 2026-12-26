// A small in-memory cache: entries expire after `ttlMs`, and the least recently used one is
// dropped once there are more than `max`, so memory stays bounded however many people log in.
// The app runs as a single process, so there are no other copies to keep in step.
export class TtlCache {
  #entries = new Map(); // oldest use first
  #loading = new Map();
  #max;
  #ttlMs;
  #now;

  constructor({ max, ttlMs, now = () => Date.now() }) {
    this.#max = max;
    this.#ttlMs = ttlMs;
    this.#now = now;
  }

  get size() {
    return this.#entries.size;
  }

  get(key) {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    this.#entries.delete(key);
    if (entry.expires <= this.#now()) return undefined;
    this.#entries.set(key, entry); // most recently used
    return entry.value;
  }

  set(key, value, ttlMs = this.#ttlMs) {
    this.#entries.delete(key);
    this.#entries.set(key, { value, expires: this.#now() + ttlMs });
    if (this.#entries.size > this.#max) this.#entries.delete(this.#entries.keys().next().value);
  }

  // Forgets a key. A load already under way for it finishes, but its result isn't kept: it may
  // have read the data from before the change.
  delete(key) {
    this.#entries.delete(key);
    this.#loading.delete(key);
  }

  // The cached value, or the result of load(). Requests that arrive together share one load.
  // load() returns { value, ttlMs? }; leave `value` undefined to not keep it. Errors aren't kept.
  async load(key, load) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    if (this.#loading.has(key)) return this.#loading.get(key);

    const loading = load().then(
      ({ value, ttlMs }) => {
        if (this.#loading.get(key) === loading) {
          this.#loading.delete(key);
          if (value !== undefined) this.set(key, value, ttlMs);
        }
        return value;
      },
      (err) => {
        if (this.#loading.get(key) === loading) this.#loading.delete(key);
        throw err;
      }
    );
    this.#loading.set(key, loading);
    return loading;
  }
}
