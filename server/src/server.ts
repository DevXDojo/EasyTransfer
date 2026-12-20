import { createSignal } from "./signaling.js";
createSignal(Number(process.env.PORT || 3000));
