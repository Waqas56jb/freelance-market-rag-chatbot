import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/bitter/700.css";
import "@fontsource/work-sans/400.css";
import "@fontsource/work-sans/500.css";
import "@fontsource/work-sans/600.css";
import "./styles/tokens.css";
import "./styles/widget.css";
import App from "./App";
import { loadWidgetConfig } from "./services/chatApi";

/* The admin's texts and colours are loaded first; on any error the built-in ones are used. */
loadWidgetConfig().then(() =>
  createRoot(document.getElementById("root")).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
);
