import type {
  Poe2PriceNotice,
  TabletLayerStatus,
} from "../../../ipc/price-patch";

export class OperationOutput {
  poe2PriceNotice?: Poe2PriceNotice;
  tabletAffixes?: TabletLayerStatus;
  wholeTablets?: TabletLayerStatus;
  private pending = "";

  write(chunk: string) {
    const lines = (this.pending + chunk).split("\n");
    this.pending = lines.pop()!.slice(-512);
    for (const line of lines) this.parse(line);
  }

  end() {
    this.parse(this.pending);
    this.pending = "";
  }

  private parse(line: string) {
    const poe2 = /^__POE2_PRICES__(core|cached|runtime-failed)\r?$/.exec(line);
    if (poe2) this.poe2PriceNotice = poe2[1] as Poe2PriceNotice;
    const match =
      /^__POE_TABLET_LAYER__(applied|unavailable|unknown|disabled)\r?$/.exec(
        line,
      );
    if (match) this.tabletAffixes = match[1] as TabletLayerStatus;
    const whole =
      /^__POE_WHOLE_TABLETS__(applied|unavailable|unknown|disabled)\r?$/.exec(
        line,
      );
    if (whole) this.wholeTablets = whole[1] as TabletLayerStatus;
  }
}
