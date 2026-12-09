import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/bitter/700.css";
import "@fontsource/work-sans/400.css";
import "@fontsource/work-sans/500.css";
import "@fontsource/work-sans/600.css";
import "./styles/tokens.css";
import "./styles/widget.css";
import App from "./App";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
