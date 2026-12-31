<template>
  <div class="flex gap-px">
    <template v-if="builtin">
      <button
        @click="open(false)"
        class="!min-w-0 rounded-l bg-gray-700 px-2 text-gray-400"
      >
        {{ t(text) }}
      </button>
      <button
        @click="open(true)"
        class="!min-w-0 rounded-r bg-gray-700 px-2 text-gray-400"
      >
        <i class="fas fa-external-link-alt text-xs" />
      </button>
    </template>
    <button
      v-else
      @click="open(true)"
      class="!min-w-0 rounded bg-gray-700 px-2 text-gray-400"
    >
      {{ t(text) }} <i class="fas fa-external-link-alt text-xs" />
    </button>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, inject, computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/widgets";

export default defineComponent({
  props: {
    getLink: {
      type: Function as PropType<() => string>,
      required: true,
    },
    text: {
      type: String,
      // Albert 定制版 v1.3：接上既有 i18n 鍵 trade_result.trade（繁中「交易」），
      // 原版預設 "Trade" 查不到鍵、永遠顯示英文
      default: ":trade",
    },
  },
  setup(props) {
    const showBrowser = inject<(url: string) => void>("builtin-browser")!;
    const { t } = useI18nNs("trade_result");

    return {
      t,
      builtin: computed(() => {
        if (!Host.isElectron) return false;
        const priceCheck = AppConfig("price-check") as PriceCheckWidget;
        return priceCheck.builtinBrowser;
      }),
      open(isExternal: boolean) {
        const link = props.getLink();
        if (isExternal) {
          window.open(link);
        } else {
          showBrowser(link);
        }
      },
    };
  },
});
</script>
