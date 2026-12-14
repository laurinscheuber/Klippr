import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { ScrollHudApp } from "./scroll/ScrollHudApp";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ScrollHudApp />
  </React.StrictMode>,
);
