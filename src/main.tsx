import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { api, aoMudarBandeja } from "./api";
import "./App.css";
import "./telas.css";
import "./controles.css";
import "@fontsource/outfit/300.css";
import "@fontsource/outfit/400.css";
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import { som } from "./som";

som.iniciar();
void aoMudarBandeja((v) => som.definirNaBandeja(v));
void api.naBandeja().then((v) => som.definirNaBandeja(v), () => som.definirNaBandeja(false));

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
