"use strict";

const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("wmsDesktop", {
  isElectron: true,
  platform: process.platform,
});
