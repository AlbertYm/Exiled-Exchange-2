<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    @click.self="$emit('close')"
  >
    <div
      class="w-full max-w-lg rounded border border-blue-600/70 bg-gray-900 p-4 text-gray-100 shadow-2xl"
    >
      <div
        class="mb-3 flex items-center justify-between border-b border-gray-700 pb-2"
      >
        <h3 class="text-base font-semibold text-amber-300">
          自定义 POE2 价签配色
        </h3>
        <button
          type="button"
          class="rounded px-2 py-0.5 text-gray-400 hover:bg-gray-800 hover:text-gray-100"
          @click="$emit('close')"
        >
          <i class="fas fa-times" />
        </button>
      </div>
      <p class="mb-3 text-xs leading-relaxed text-gray-400">
        点击色块选色，或输入六位十六进制色值（如 #357DC4）。保存后在下次更新物价时生效；未自定义的分档保持游戏默认渲染效果。
      </p>
      <div class="divide-y divide-gray-700/70 border-y border-gray-700/70">
        <div
          v-for="tier in PRICE_TIERS"
          :key="tier"
          class="grid items-center gap-3 py-2.5"
          style="grid-template-columns: 1fr 104px 32px 92px 42px"
        >
          <div>
            <div class="text-sm font-medium text-gray-100">
              {{ labels[tier] }}
            </div>
            <div class="text-xs text-gray-500">
              {{ draft[tier] === undefined ? defaultNames[tier] : "自定义" }}
            </div>
          </div>
          <div
            class="flex overflow-hidden rounded border border-gray-700 text-sm font-semibold"
            style="
              background: linear-gradient(90deg, #1b1712 50%, #e8dac1 50%);
            "
          >
            <span
              class="w-1/2 py-1 text-center"
              :style="sampleTextStyle(tier)"
              >{{ samples[tier] }}</span
            >
            <span
              class="w-1/2 py-1 text-center"
              :style="sampleTextStyle(tier)"
              >{{ samples[tier] }}</span
            >
          </div>
          <label
            class="relative block h-7 w-8 cursor-pointer overflow-hidden rounded border border-gray-600"
            :style="{ background: swatch(tier, draft) }"
            :title="`选择 ${labels[tier]} 颜色`"
          >
            <input
              type="color"
              class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              :value="isValidHex(draft[tier]) ? draft[tier] : preview[tier]"
              @input="onColorInput(tier, $event)"
            />
          </label>
          <input
            type="text"
            spellcheck="false"
            class="w-full rounded border bg-gray-800 px-2 py-1 font-mono text-xs text-gray-100 focus:border-amber-400"
            :class="
              draft[tier] !== undefined && !isValidHex(draft[tier])
                ? 'border-red-500'
                : 'border-gray-600'
            "
            :value="draft[tier] ?? preview[tier]"
            @focus="($event.target as HTMLInputElement).select()"
            @input="onColorInput(tier, $event)"
          />
          <button
            type="button"
            class="text-xs text-amber-300 hover:text-amber-200 disabled:cursor-not-allowed disabled:text-gray-600"
            :disabled="draft[tier] === undefined"
            @click="resetTier(tier)"
          >
            还原
          </button>
        </div>
      </div>
      <p v-if="hasInvalid" class="mt-2 text-xs text-red-400">
        请输入合法的六位十六进制颜色（例如 #357DC4）。
      </p>
      <p v-else class="mt-2 text-xs text-gray-500">
        深浅背景仅供对比预览；顶价 D 自定义后将显示为所选纯色。
      </p>
      <div class="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          class="text-xs text-gray-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:text-gray-600"
          :disabled="Object.keys(draft).length === 0"
          @click="draft = {}"
        >
          恢复流放 2 默认配色
        </button>
        <div class="flex gap-2">
          <button
            type="button"
            class="rounded border border-gray-600 bg-gray-800 px-3 py-1.5 text-xs text-gray-200 hover:bg-gray-700"
            @click="$emit('close')"
          >
            取消
          </button>
          <button
            type="button"
            class="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="disabled || hasInvalid"
            @click="$emit('save', { ...draft })"
          >
            保存配色
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, ref, watch, type PropType } from "vue";
import {
  PRICE_TIERS,
  type PricePalette,
  type PriceTier,
} from "@ipc/price-patch";

const PREVIEW: Record<PriceTier, string> = {
  low: "#8A969C",
  chaos: "#357DC4",
  highChaos: "#995BC7",
  divine: "#D6A02C",
  topDivine: "#D5533F",
};

const DEFAULT_NAMES: Record<PriceTier, string> = {
  low: "原色",
  chaos: "冷蓝",
  highChaos: "紫色",
  divine: "金色",
  topDivine: "红金渐变",
};

const LABELS: Record<PriceTier, string> = {
  low: "E 档",
  chaos: "常规 C",
  highChaos: "高价 C",
  divine: "常规 D",
  topDivine: "顶价 D",
};

const SAMPLES: Record<PriceTier, string> = {
  low: "5E",
  chaos: "1C",
  highChaos: "18C",
  divine: "1D",
  topDivine: "80D",
};

function isValidHex(value?: string): boolean {
  return Boolean(value && /^#[0-9a-fA-F]{6}$/.test(value));
}

export function priceTierSwatch(
  tier: PriceTier,
  palette: PricePalette,
): string {
  if (isValidHex(palette[tier])) return palette[tier]!;
  return tier === "topDivine"
    ? "linear-gradient(135deg, #E64B33 20%, #FFCD4D 90%)"
    : PREVIEW[tier];
}

export default defineComponent({
  props: {
    open: { type: Boolean, required: true },
    palette: { type: Object as PropType<PricePalette>, required: true },
    disabled: { type: Boolean, default: false },
  },
  emits: ["close", "save"],
  setup(props) {
    const draft = ref<PricePalette>({});

    watch(
      () => props.open,
      (isOpen) => {
        if (isOpen) {
          draft.value = { ...props.palette };
        }
      },
      { immediate: true },
    );

    const hasInvalid = computed(() =>
      PRICE_TIERS.some(
        (key) => draft.value[key] !== undefined && !isValidHex(draft.value[key]),
      ),
    );

    function onColorInput(tier: PriceTier, event: Event) {
      const input = event.target as HTMLInputElement;
      const raw = input.value.trim().toUpperCase();
      const normalized = raw && !raw.startsWith("#") ? `#${raw}` : raw;
      draft.value = { ...draft.value, [tier]: normalized };
      if (input.type === "text" && input.value !== normalized) {
        input.value = normalized;
      }
    }

    function resetTier(tier: PriceTier) {
      const next = { ...draft.value };
      delete next[tier];
      draft.value = next;
    }

    function sampleTextStyle(tier: PriceTier) {
      const bg = priceTierSwatch(tier, draft.value);
      if (bg.startsWith("linear-gradient")) {
        return {
          backgroundImage: bg,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
        };
      }
      return { color: bg };
    }

    return {
      PRICE_TIERS,
      preview: PREVIEW,
      defaultNames: DEFAULT_NAMES,
      labels: LABELS,
      samples: SAMPLES,
      draft,
      hasInvalid,
      isValidHex,
      swatch: priceTierSwatch,
      onColorInput,
      resetTier,
      sampleTextStyle,
    };
  },
});
</script>
