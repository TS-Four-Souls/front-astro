interface Storage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

// localStorage throws (SecurityError) when the browser blocks site storage, e.g. with
// "block all cookies": behave as if nothing is stored rather than crashing the page.
const browserStorage: Storage = {
  getItem: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};

const nodeStorage: Storage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

export const storage: Storage =
  typeof window !== "undefined" ? browserStorage : nodeStorage;
