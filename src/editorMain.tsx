import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { EditorApp } from "./editor/EditorApp";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <EditorApp />
  </React.StrictMode>,
);
