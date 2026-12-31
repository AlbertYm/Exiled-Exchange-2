import path from "path";
import { app, Tray, Menu, shell, nativeImage, dialog } from "electron";
import type { ServerEvents } from "./server";
import type { PricePatchManager } from "./price-patch/PricePatchManager";

export class AppTray {
  public overlayKey = "Shift + Space";
  private tray: Tray;
  private pricePatch?: PricePatchManager;
  serverPort = 0;

  constructor(server: ServerEvents) {
    let trayImage = nativeImage.createFromPath(
      path.join(
        __dirname,
        process.env.STATIC!,
        process.platform === "win32" ? "icon.ico" : "icon.png",
      ),
    );

    if (process.platform === "darwin") {
      // Mac image size needs to be smaller, or else it looks huge. Size
      // guideline is from https://iconhandbook.co.uk/reference/chart/osx/
      trayImage = trayImage.resize({ width: 22, height: 22 });
    }

    this.tray = new Tray(trayImage);
    this.tray.setToolTip(`Exiled Exchange 2 v${app.getVersion()}`);
    this.rebuildMenu();

    server.onEventAnyClient("CLIENT->MAIN::user-action", ({ action }) => {
      if (action === "quit") {
        this.requestQuit();
      }
    });
  }

  attachPricePatch(manager: PricePatchManager) {
    this.pricePatch = manager;
    manager.onStateChange(() => this.rebuildMenu());
    this.rebuildMenu();
  }

  private requestQuit() {
    if (this.pricePatch?.isRunning()) {
      void dialog.showMessageBox({
        type: "warning",
        title: "物价补丁任务进行中",
        message:
          "当前正在写入或还原 POE2 物价补丁，请等待任务完成或在「物价补丁」页面停止后再退出，以免损坏游戏文件。",
      });
      return;
    }
    app.quit();
  }

  rebuildMenu() {
    const running = this.pricePatch?.isRunning() ?? false;
    this.tray.setToolTip(
      running
        ? `Exiled Exchange 2 v${app.getVersion()}（物价补丁执行中）`
        : `Exiled Exchange 2 v${app.getVersion()}`,
    );

    const pricePatchItems: Electron.MenuItemConstructorOptions[] =
      this.pricePatch
        ? [
            { type: "separator" },
            {
              label: "物价补丁（在浏览器打开）",
              click: () => {
                shell.openExternal(
                  `http://localhost:${this.serverPort}/#price-patch`,
                );
              },
            },
            {
              label: this.pricePatch.getTrayStatusLabel(),
              enabled: false,
            },
            {
              label: "立即自动更新物价",
              enabled: this.pricePatch.canTriggerAutoUpdate(),
              click: () => {
                this.pricePatch?.triggerAutoUpdateNow();
              },
            },
          ]
        : [];

    const contextMenu = Menu.buildFromTemplate([
      {
        label: "Settings/League",
        click: () => {
          dialog.showMessageBox({
            title: "Settings",
            message: `Open Path of Exile 2 and press "${this.overlayKey}". Click on the button with cog icon there.`,
          });
        },
      },
      {
        label: "Open in Browser",
        click: () => {
          shell.openExternal(`http://localhost:${this.serverPort}`);
        },
      },
      ...pricePatchItems,
      { type: "separator" },
      {
        label: "Open config folder",
        click: () => {
          shell.openPath(path.join(app.getPath("userData"), "apt-data"));
        },
      },
      {
        label: "Quit",
        click: () => {
          this.requestQuit();
        },
      },
    ]);

    this.tray.setContextMenu(contextMenu);
  }
}
