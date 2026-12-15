import { createContext, useContext } from 'solid-js';

/**
 * Support staff sign in to the console with the read-only "support" role. Only administrators write
 * (the dashboard-auth backend enforces it); the UI hides or disables every write control for support.
 * Support can still answer and re-status support requests, which the backend allows for both roles.
 */
const CanWriteContext = createContext<() => boolean>(() => false);

export const CanWriteProvider = CanWriteContext.Provider;

/** Reads the context: whether the signed-in role may write (`admin`). */
export function useCanWrite() {
  return useContext(CanWriteContext);
}
