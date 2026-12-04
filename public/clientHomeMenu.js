import { createHomeMenu } from "./typed-client/desktop/navigation.js";

export const { closeHeaderMenus, bindHomeMenu } = createHomeMenu(() => document);
