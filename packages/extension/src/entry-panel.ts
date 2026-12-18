import { chromeCollector } from "./collect-chrome.js";
import { start } from "./panel.js";

start(document.getElementById("app")!, chromeCollector);
