import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const SHOW_MS = 2600;
const ToastContext = createContext(() => {});

/* Short status message at the bottom of the screen. Call useToast()("Saved") from any page. */
export function ToastProvider({ children }) {
  const [message, setMessage] = useState("");
  const timer = useRef(null);

  const showToast = useCallback((text) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(""), SHOW_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div className="toast" role="status" hidden={!message}>{message}</div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
