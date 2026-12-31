<template>
  <!-- Render nothing directly, all behavior is applied to the element passed via ref -->
  <tr
    ref="target"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
  >
    <td class="whitespace-nowrap px-2">
      <span
        :class="{
          'line-through': false,
        }"
        >{{ result.priceAmount }}
        {{ currencyDisplayName(result.priceCurrency)
        }}{{
          result.normalizedPriceCurrency &&
          result.priceCurrency !== result.normalizedPriceCurrency.id &&
          result.priceCurrency !== "divine" &&
          result.normalizedPrice
            ? ` (${result.normalizedPrice} ${currencyAbbrevDisplayName(result.normalizedPriceCurrency.abbrev)})`
            : ""
        }}</span
      >
      <span
        v-if="result.listedTimes > 2"
        class="-mr-2 rounded bg-gray-400 px-1 text-gray-800"
        ><span class="font-sans">×</span> {{ result.listedTimes }}</span
      ><i v-else-if="!result.hasNote" class="fas fa-question" />
    </td>
    <td v-if="item.stackSize" class="px-2 text-right">
      {{ result.stackSize }}
    </td>

    <td v-if="itemLevel" class="whitespace-nowrap px-2 text-right">
      {{ result.itemLevel }}
    </td>
    <td
      v-if="isGem || item.category === ItemCategory.UncutGem"
      class="whitespace-nowrap pl-2"
    >
      {{ result.level }}
    </td>
    <td v-if="isGem || grantsSkill" class="whitespace-nowrap pl-2">
      {{ result.gemSockets }}
    </td>
    <td
      v-if="(quality && !quality.disabled) || isGem"
      class="whitespace-nowrap px-2 text-right text-blue-400"
    >
      {{ result.quality }}
    </td>
    <!-- Albert 定制版：商家常駐顯示，點擊跳官方市集該商家掛單 -->
    <td class="max-w-0 truncate whitespace-nowrap px-2">
      <span
        v-if="result.isMine"
        class="rounded bg-gray-400 px-1 text-gray-800"
        >{{ t("You") }}</span
      >
      <button
        v-else
        class="font-sans text-xs text-amber-300 underline decoration-dotted underline-offset-2 hover:text-amber-200"
        :title="result.accountName"
        @click.stop="openSeller"
      >
        {{ showSeller === "ign" ? result.ign : result.accountName
        }}<span v-if="cooldownWait > 0" class="text-gray-400">
          （冷卻 {{ cooldownWait }}s）</span
        >
      </button>
      <span
        v-if="result.inDemand"
        class="ml-1 rounded bg-yellow-500 px-1 text-black"
        >{{ t("in demand") }}</span
      >
      <span
        v-if="result.gone"
        class="ml-1 rounded border-2 border-red-500 px-1 text-red-500"
        >{{ t("Gone") }}</span
      >
    </td>
    <td class="whitespace-nowrap pl-4 pr-2">
      <div class="inline-flex items-center">
        <div
          class="account-status"
          :class="
            result.isInstantBuyout ? 'instantBuyout' : result.accountStatus
          "
        ></div>
        <div class="ml-1 font-sans text-xs">
          {{ result.relativeDate }}
        </div>
      </div>
      <span
        v-if="false"
        class="ml-1 rounded bg-gray-400 px-1 text-gray-800"
        >{{ t("You") }}</span
      >
      <span
        v-if="false"
        class="ml-1 rounded bg-yellow-500 px-1 text-black"
        >{{ t("in demand") }}</span
      >
      <span
        v-if="false"
        class="ml-1 rounded border border-red-500 px-1 text-red-500"
        >{{ t("Gone") }}</span
      >
    </td>
  </tr>
  <div ref="content">
    <!-- isHovered is mostly used here to prevent tooltip from rendering on initial load, tooltip is kinda expensive to mount -->
    <tooltip-item :result="result" v-if="isHovered" />
  </div>
</template>

<script lang="ts">
import {
  computed,
  inject,
  defineComponent,
  onBeforeUnmount,
  onMounted,
  PropType,
  ref,
} from "vue";
import { PricingResult } from "./pathofexile-trade";
import { ParsedItem } from "@/parser/ParsedItem";
import { FilterNumeric } from "../filters/interfaces";
import { useI18nNs } from "@/web/i18n";
import { PriceCheckWidget } from "@/web/overlay/widgets";
import tippy, { Instance } from "tippy.js";
import "tippy.js/dist/tippy.css";
import { AppConfig } from "@/web/Config";
import { ItemCategory } from "@/parser";
import TooltipItem from "./TooltipItem.vue";
import {
  currencyAbbrevDisplayName,
  currencyDisplayName,
} from "./currency-name";
import { GEM, GRANTS_REAL_SKILL } from "@/parser/meta";
import { tryOpenSellerLink } from "./seller-link-cooldown";

export default defineComponent({
  name: "TradeItem",
  components: { TooltipItem },
  props: {
    result: {
      type: Object as PropType<
        PricingResult & {
          listedTimes: number;
        }
      >,
      required: true,
    },
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
    showSeller: {
      type: [Boolean, String] as PropType<PriceCheckWidget["showSeller"]>,
      default: undefined,
    },
    getSellerLink: {
      type: Function as PropType<(accountName: string) => string>,
      default: undefined,
    },
    itemLevel: {
      type: Object as PropType<FilterNumeric>,
      default: undefined,
    },
    quality: {
      type: Object as PropType<FilterNumeric>,
      default: undefined,
    },
  },

  setup(props) {
    const tooltipOption = computed(
      () => AppConfig<PriceCheckWidget>("price-check")!.itemHoverTooltip,
    );
    const target = ref<HTMLElement>(null!);
    const content = ref<HTMLElement>(null!);
    const { t } = useI18nNs("trade_result");
    const showBrowser = inject<(url: string) => void>("builtin-browser");
    let instance: Instance;

    // Shift Key Detection
    const isShiftPressed = ref(false);
    const isHovered = ref(false); // Track hover state

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Shift") {
        instance.enable();
        if (isHovered.value) {
          instance.show();
        }
        isShiftPressed.value = true;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Shift") {
        instance.hide();
        instance.disable();
        isShiftPressed.value = false;
      }
    };

    onMounted(() => {
      if (tooltipOption.value === "off") return;
      if (tooltipOption.value === "keybind") {
        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
      }

      // tippy stuff
      instance = tippy(target.value, {
        content: content.value,
        interactive: true,
        theme: "item-tooltip",
        trigger: "mouseenter",
        placement: "left",
        arrow: true,
        delay: [0, 0],
        animation: false,
        maxWidth: "none",
      });
      if (tooltipOption.value === "keybind") {
        instance.disable();
      }
    });

    onBeforeUnmount(() => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);

      instance?.destroy();
    });
    const cooldownWait = ref(0);
    let cooldownTimer: ReturnType<typeof setInterval> | undefined;
    return {
      t,
      cooldownWait,
      openSeller() {
        if (!props.getSellerLink || !showBrowser) return;
        const key = `${props.result.accountName}|${props.item.info?.name ?? ""}`;
        const { ok, waitSec } = tryOpenSellerLink(key);
        if (!ok) {
          cooldownWait.value = waitSec;
          clearInterval(cooldownTimer);
          cooldownTimer = setInterval(() => {
            cooldownWait.value = Math.max(0, cooldownWait.value - 1);
            if (cooldownWait.value === 0) clearInterval(cooldownTimer);
          }, 1000);
          return;
        }
        cooldownWait.value = 0;
        showBrowser(props.getSellerLink(props.result.accountName));
      },
      currencyDisplayName,
      currencyAbbrevDisplayName,
      target,
      content,
      isHovered,
      isShiftPressed,
      ItemCategory,
      isGem: computed(
        () => props.item.category && GEM.has(props.item.category),
      ),
      grantsSkill: computed(
        () => props.item.category && GRANTS_REAL_SKILL.has(props.item.category),
      ),
    };
  },
});
</script>

<style lang="postcss">
.tippy-box[data-theme~="item-tooltip"] {
  @apply h-fit w-fit;
  /* hiding box more */
  @apply bg-transparent shadow-none;
}

div[data-tippy-root] .tippy-box[data-theme~="item-tooltip"] {
  @apply bg-transparent;
}

.tippy-box[data-theme~="item-tooltip"] .tippy-content {
  @apply h-fit w-fit p-0;
}

.tippy-box[data-theme~="item-tooltip"] > .tippy-arrow::before {
  @apply text-white;
}
</style>
