<template>
  <div class="flex h-full flex-col gap-3 p-3 text-gray-100">
    <!-- Top Header & Sub-tabs -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-700 pb-2"
    >
      <div>
        <div class="flex items-center gap-2">
          <h2 class="text-base font-semibold text-amber-300">
            POE2 物价补丁工作台
          </h2>
          <span
            class="rounded px-2 py-0.5 text-xs"
            :class="
              pp.running.value
                ? 'border border-amber-500/60 bg-amber-900/40 text-amber-200'
                : 'border border-gray-600 bg-gray-900 text-gray-300'
            "
          >
            {{ pp.running.value ? "任务执行中" : "已就绪" }}
          </span>
        </div>
        <p class="mt-0.5 text-xs text-gray-400">
          自动抓取国际服 / 国服行情并标注 POE2 游戏内通货、传奇、碑牌价格与岛屿传言提示（配置自动保存）
        </p>
      </div>
      <div class="flex items-center gap-1 rounded bg-gray-900 p-1">
        <button
          type="button"
          class="rounded px-2.5 py-1 text-xs transition-colors"
          :class="
            activeTab === 'workspace'
              ? 'bg-blue-700 font-medium text-white'
              : 'text-gray-400 hover:text-gray-100'
          "
          @click="activeTab = 'workspace'"
        >
          <i class="fas fa-hammer mr-1" />工作台
        </button>
        <button
          type="button"
          class="rounded px-2.5 py-1 text-xs transition-colors"
          :class="
            activeTab === 'history'
              ? 'bg-blue-700 font-medium text-white'
              : 'text-gray-400 hover:text-gray-100'
          "
          @click="activeTab = 'history'"
        >
          <i class="fas fa-history mr-1" />运行记录
          <span
            v-if="pp.state.value.history.length"
            class="ml-1 rounded bg-gray-800 px-1.5 text-[11px] text-amber-300"
            >{{ pp.state.value.history.length }}</span
          >
        </button>
        <button
          type="button"
          class="rounded px-2.5 py-1 text-xs transition-colors"
          :class="
            activeTab === 'maintenance'
              ? 'bg-blue-700 font-medium text-white'
              : 'text-gray-400 hover:text-gray-100'
          "
          @click="activeTab = 'maintenance'"
        >
          <i class="fas fa-clock mr-1" />自动更新与维护
        </button>
      </div>
    </div>

    <!-- Environment & Notification Banners -->
    <div
      v-if="!pp.state.value.platformSupported"
      class="rounded border border-red-700/70 bg-red-900/30 px-3 py-2 text-xs text-red-200"
    >
      <i class="fas fa-exclamation-triangle mr-1.5" />
      POE2 物价补丁引擎仅支持 Windows 平台。
    </div>
    <div
      v-else-if="!pp.loading.value && !pp.state.value.runtimeAvailable"
      class="rounded border border-amber-600/70 bg-amber-900/30 px-3 py-2 text-xs text-amber-200"
    >
      <i class="fas fa-box-open mr-1.5" />
      未检测到已准备的物价补丁引擎运行库。如在本地开发运行，请先在
      <code class="rounded bg-black/40 px-1">main</code> 目录执行
      <code class="rounded bg-black/40 px-1"
        >npm run prepare:price-patch-runtime</code
      >；如为安装版，请重新安装完整安装包。
    </div>
    <div
      v-if="isElectronOverlay"
      class="rounded border border-blue-700/60 bg-gray-900/80 px-3 py-1.5 text-xs text-gray-300"
    >
      <i class="fas fa-info-circle mr-1.5 text-amber-300" />
      当前处于游戏悬浮窗模式。写入或还原补丁时需先关闭游戏，未开游戏时可通过系统托盘右键「物价补丁（在浏览器打开）」访问本页。
    </div>

    <div
      v-if="notice"
      class="flex items-center justify-between rounded border px-3 py-2 text-xs"
      :class="
        notice.kind === 'error'
          ? 'border-red-600/70 bg-red-900/40 text-red-200'
          : notice.kind === 'warning'
            ? 'border-amber-600/70 bg-amber-900/40 text-amber-200'
            : 'border-green-600/70 bg-green-900/40 text-green-200'
      "
    >
      <span>{{ notice.text }}</span>
      <button
        type="button"
        class="ml-3 text-gray-300 hover:text-white"
        @click="notice = null"
      >
        <i class="fas fa-times" />
      </button>
    </div>

    <div
      v-if="pp.error.value"
      class="flex items-center justify-between rounded border border-red-600/70 bg-red-900/40 px-3 py-2 text-xs text-red-200"
    >
      <span>{{ pp.error.value }}</span>
      <button
        type="button"
        class="ml-3 text-red-200 hover:text-white"
        @click="pp.error.value = ''"
      >
        <i class="fas fa-times" />
      </button>
    </div>

    <!-- Loading State -->
    <div
      v-if="pp.loading.value"
      class="flex flex-1 items-center justify-center py-12 text-gray-400"
    >
      <i class="fas fa-spinner fa-spin mr-2 text-amber-300" />
      正在加载 POE2 物价补丁工作台…
    </div>

    <!-- TAB 1: WORKSPACE -->
    <template v-else-if="activeTab === 'workspace'">
      <!-- Client & League Card -->
      <section
        class="rounded border border-gray-700 bg-gray-900/90 p-3 shadow-inner"
      >
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex min-w-[16rem] flex-1 items-center gap-1.5">
            <input
              v-model.trim="manualPath"
              type="text"
              class="w-full rounded border border-gray-700 bg-black/50 px-2.5 py-1.5 font-mono text-xs text-gray-100 placeholder-gray-500 focus:border-amber-400"
              placeholder="输入或选择 POE2 游戏根目录（包含 Content.ggpk 或 Bundles2）"
              :disabled="clientControlsDisabled"
              @keyup.enter="applyManualPath"
            />
            <button
              type="button"
              class="shrink-0 rounded border border-gray-600 bg-gray-800 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-gray-700 disabled:opacity-50"
              :disabled="
                clientControlsDisabled ||
                !manualPath ||
                manualPath === pp.directory.value
              "
              @click="applyManualPath"
            >
              识别
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1.5 text-xs text-gray-100 hover:bg-gray-700 disabled:opacity-50"
              :disabled="clientControlsDisabled"
              @click="browseDirectory"
            >
              <i class="fas fa-folder-open mr-1 text-amber-300" />选择目录
            </button>
            <button
              type="button"
              class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-gray-700 disabled:opacity-50"
              :disabled="clientControlsDisabled"
              title="若游戏直接装在盘符下（如 D:\），可直接选择 Content.ggpk / PathOfExile.exe / _.index.bin"
              @click="browseFile"
            >
              <i class="fas fa-file mr-1 text-gray-400" />选择文件
            </button>
            <button
              type="button"
              class="rounded border border-blue-600/80 bg-blue-900/50 px-2.5 py-1.5 text-xs text-amber-200 hover:bg-blue-800/60 disabled:opacity-50"
              :disabled="clientControlsDisabled"
              @click="discoverClients"
            >
              <i
                class="fas mr-1"
                :class="searching ? 'fa-spinner fa-spin' : 'fa-search'"
              />自动识别
            </button>
          </div>
        </div>

        <!-- Discovered clients picker -->
        <div
          v-if="showDiscovered"
          class="mt-2.5 rounded border border-blue-700/60 bg-gray-800/90 p-2.5"
        >
          <div class="mb-1.5 flex items-center justify-between">
            <span class="text-xs font-medium text-amber-300">
              检测到的 POE2 客户端（{{ pp.clients.value.length }}）
            </span>
            <button
              type="button"
              class="text-xs text-gray-400 hover:text-gray-200"
              @click="showDiscovered = false"
            >
              收起
            </button>
          </div>
          <div
            v-if="pp.clients.value.length === 0"
            class="text-xs text-gray-400"
          >
            未自动发现 POE2 客户端。请点击上方「选择目录」，或当游戏装在盘符根目录时点击「选择文件」定位
            Content.ggpk / 游戏程序。
          </div>
          <div v-else class="flex flex-col gap-1.5">
            <button
              v-for="item in pp.clients.value"
              :key="item.path"
              type="button"
              class="flex items-center justify-between rounded border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-left text-xs hover:border-amber-400/70"
              @click="chooseDiscovered(item.path)"
            >
              <div>
                <div class="font-medium text-gray-100">
                  {{ item.displayName }}
                  <span
                    class="ml-1.5 rounded bg-gray-800 px-1.5 py-0.5 text-[11px] text-amber-300"
                    >{{ item.language }}</span
                  >
                </div>
                <div class="font-mono text-[11px] text-gray-400">
                  {{ item.path }}
                </div>
              </div>
              <span class="text-amber-300">选择</span>
            </button>
          </div>
        </div>

        <!-- Client Recognition & League Picker -->
        <div
          class="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-800 pt-2.5"
        >
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <template v-if="pp.client.value">
              <span
                class="rounded border border-green-600/60 bg-green-900/40 px-2 py-0.5 text-green-300"
              >
                <i class="fas fa-check-circle mr-1" />目录已识别
              </span>
              <span class="font-medium text-gray-100">{{
                pp.client.value.displayName
              }}</span>
              <span class="rounded bg-gray-800 px-1.5 py-0.5 text-gray-300">{{
                pp.client.value.language
              }}</span>
              <span class="text-gray-400">
                价格来源：{{ pp.sourceLabel.value }}
              </span>
            </template>
            <template v-else>
              <i
                v-if="pp.querying.value"
                class="fas fa-spinner fa-spin text-amber-300"
              />
              <span class="text-gray-400">
                {{
                  pp.querying.value
                    ? "正在识别客户端，请稍候…"
                    : "支持官服 GGPK、Steam / Epic 国际服与国服 WeGame"
                }}
              </span>
            </template>
          </div>

          <div class="flex items-center gap-1.5">
            <label for="pp-league" class="text-xs text-gray-400"
              >价格赛季</label
            >
            <select
              id="pp-league"
              class="min-w-[13rem] rounded border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-100 focus:border-amber-400 disabled:opacity-50"
              :value="pp.selectedLeague.value"
              :disabled="
                pp.running.value ||
                !pp.client.value ||
                pp.leagueLoading.value ||
                pp.leagueSaving.value
              "
              @change="onLeagueChange"
            >
              <option
                v-for="opt in pp.leagueOptions.value"
                :key="opt.value"
                :value="opt.value"
              >
                {{ opt.label }}
              </option>
            </select>
            <button
              type="button"
              class="rounded border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-300 hover:text-amber-300 disabled:opacity-50"
              :disabled="
                pp.running.value ||
                !pp.client.value ||
                pp.leagueLoading.value ||
                pp.leagueSaving.value
              "
              title="刷新赛季列表"
              @click="pp.refreshLeagues(true)"
            >
              <i
                class="fas fa-sync-alt"
                :class="{ 'fa-spin': pp.leagueLoading.value }"
              />
            </button>
          </div>
        </div>

        <div
          v-if="pp.leagueNotice.value"
          class="mt-2 rounded border border-blue-700/60 bg-blue-900/20 px-2.5 py-1.5 text-xs text-amber-200"
        >
          <i class="fas fa-info-circle mr-1" />{{ pp.leagueNotice.value }}
        </div>
      </section>

      <!-- Two-column Workspace -->
      <div class="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        <!-- Left Column: Patch Configuration -->
        <section
          class="flex flex-col gap-3 overflow-y-auto rounded border border-gray-700 bg-gray-900/90 p-3 lg:col-span-5"
        >
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-amber-300">补丁内容</h3>
            <div class="flex items-center gap-2 text-xs">
              <span
                :class="
                  pp.saveError.value ? 'text-red-400' : 'text-gray-500'
                "
              >
                {{
                  pp.saving.value
                    ? "正在保存…"
                    : pp.saveError.value
                      ? "保存失败"
                      : "配置已自动保存"
                }}
              </span>
              <button
                type="button"
                class="text-amber-300 hover:text-amber-200 disabled:opacity-50"
                :disabled="configDisabled"
                @click="enableAllOptions"
              >
                全部开启
              </button>
            </div>
          </div>

          <!-- Patch Scope -->
          <div>
            <div class="mb-1.5 text-xs font-medium text-gray-300">更新范围</div>
            <div class="grid grid-cols-2 gap-1.5">
              <button
                v-for="item in scopeChoices"
                :key="item.value"
                type="button"
                class="rounded border px-2.5 py-2 text-left transition-colors disabled:opacity-50"
                :class="
                  pp.settings.value.patchScope === item.value
                    ? 'border-amber-400 bg-blue-900/40 text-gray-100'
                    : 'border-gray-700 bg-gray-800/70 text-gray-300 hover:border-gray-500'
                "
                :disabled="configDisabled"
                @click="selectScope(item.value)"
              >
                <div class="flex items-center justify-between text-xs font-medium">
                  <span>{{ item.label }}</span>
                  <i
                    v-if="pp.settings.value.patchScope === item.value"
                    class="fas fa-check-circle text-amber-300"
                  />
                </div>
                <div class="mt-0.5 text-[11px] text-gray-400">
                  {{ item.desc }}
                </div>
              </button>
            </div>
          </div>

          <!-- Tablet Options -->
          <div class="rounded border border-gray-700/80 bg-gray-800/50 p-2.5">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold text-gray-200">碑牌显示</span>
              <span class="text-[11px] text-gray-500">最新赛季独立报价</span>
            </div>
            <div class="space-y-2">
              <label class="flex cursor-pointer items-center justify-between gap-2">
                <div>
                  <div class="text-xs font-medium text-gray-200">碑牌价格</div>
                  <div class="text-[11px] text-gray-400">
                    底材与暗金整件参考价
                  </div>
                </div>
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-amber-500"
                  :checked="pp.settings.value.tabletPrices"
                  :disabled="configDisabled"
                  @change="
                    savePatch({
                      tabletPrices: ($event.target as HTMLInputElement).checked,
                    })
                  "
                />
              </label>

              <label class="flex cursor-pointer items-center justify-between gap-2">
                <div>
                  <div class="text-xs font-medium text-gray-200">
                    碑牌词缀价格
                  </div>
                  <div class="text-[11px] text-gray-400">
                    魔法与稀有碑牌词缀参考价
                  </div>
                </div>
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-amber-500"
                  :checked="pp.settings.value.tabletAffixPrices"
                  :disabled="configDisabled"
                  @change="
                    savePatch({
                      tabletAffixPrices: ($event.target as HTMLInputElement)
                        .checked,
                    })
                  "
                />
              </label>

              <label
                class="flex items-center justify-between gap-2 border-t border-gray-700/60 pt-2"
                :class="
                  affixColorsDisabled
                    ? 'cursor-not-allowed opacity-60'
                    : 'cursor-pointer'
                "
              >
                <div>
                  <div class="flex items-center gap-1.5 text-xs font-medium text-gray-200">
                    <span>词缀价签配色</span>
                    <span
                      v-if="pp.settings.value.tabletAffixPrices"
                      class="rounded bg-black/50 px-1 font-mono text-[11px]"
                      :style="{
                        color:
                          pp.settings.value.tabletAffixColors &&
                          pp.settings.value.poe2PriceColors
                            ? pp.settings.value.pricePalette?.divine ||
                              '#F1BF57'
                            : '#d3c29c',
                      }"
                      >1~2D*</span
                    >
                  </div>
                  <div class="text-[11px] text-gray-400">
                    {{
                      !pp.settings.value.tabletAffixPrices
                        ? "开启碑牌词缀价格后可调整"
                        : !pp.settings.value.poe2PriceColors
                          ? "关闭动态价签配色后全部价签为纯文字"
                          : "关闭后仅词缀用纯文字，其他价签不变"
                    }}
                  </div>
                </div>
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-amber-500"
                  :checked="pp.settings.value.tabletAffixColors"
                  :disabled="affixColorsDisabled"
                  @change="
                    savePatch({
                      tabletAffixColors: ($event.target as HTMLInputElement)
                        .checked,
                    })
                  "
                />
              </label>
            </div>
          </div>

          <!-- Island Rumour Hints -->
          <label
            class="flex items-center justify-between gap-2 rounded border border-gray-700/80 bg-gray-800/50 px-2.5 py-2"
            :class="
              configDisabled || pp.settings.value.patchScope === 'none'
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer'
            "
          >
            <div>
              <div class="text-xs font-medium text-gray-200">
                岛屿传言地图提示
              </div>
              <div class="text-[11px] text-gray-400">
                在传言名称中追加对应地图与评级
              </div>
            </div>
            <input
              type="checkbox"
              class="h-4 w-4 accent-amber-500"
              :checked="pp.settings.value.islandRumourHints"
              :disabled="
                configDisabled || pp.settings.value.patchScope === 'none'
              "
              @change="
                savePatch({
                  islandRumourHints: ($event.target as HTMLInputElement)
                    .checked,
                })
              "
            />
          </label>

          <!-- Dynamic Price Palette -->
          <div class="rounded border border-gray-700/80 bg-gray-800/50 p-2.5">
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="text-xs font-semibold text-gray-200">
                  动态价签配色
                </div>
                <div class="text-[11px] text-gray-400">
                  {{
                    pp.settings.value.poe2PriceColors
                      ? "按实时行情分五档着色"
                      : "已关闭，所有价签及碑牌词缀以纯文字显示"
                  }}
                </div>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="text-xs text-amber-300 hover:text-amber-200 disabled:opacity-50"
                  :disabled="configDisabled"
                  @click="paletteOpen = true"
                >
                  自定义颜色
                </button>
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-amber-500"
                  :checked="pp.settings.value.poe2PriceColors"
                  :disabled="configDisabled"
                  @change="
                    savePatch({
                      poe2PriceColors: ($event.target as HTMLInputElement)
                        .checked,
                    })
                  "
                />
              </div>
            </div>
            <div
              v-if="pp.settings.value.poe2PriceColors"
              class="mt-2.5 grid grid-cols-5 gap-1.5 rounded bg-gray-900/80 p-2 text-center"
            >
              <div v-for="tier in PRICE_TIERS" :key="tier">
                <div
                  class="mb-1 h-1.5 rounded-full"
                  :style="{
                    background: priceTierSwatch(
                      tier,
                      pp.settings.value.pricePalette,
                    ),
                  }"
                />
                <div class="text-[11px] font-medium text-gray-200">
                  {{ tierLabels[tier] }}
                </div>
                <div class="text-[10px] text-gray-500">
                  {{
                    pp.settings.value.pricePalette?.[tier]
                      ? "自定义"
                      : tierDefaultNames[tier]
                  }}
                </div>
              </div>
            </div>
          </div>

          <div
            class="mt-auto flex items-start gap-1.5 rounded bg-black/40 px-2.5 py-2 text-[11px] text-gray-400"
          >
            <i class="fas fa-shield-alt mt-0.5 text-amber-400" />
            <span>
              请先彻底关闭 POE2 游戏本体与启动器。修改游戏文件存在封号风险，请自行评估后使用。
            </span>
          </div>
        </section>

        <!-- Right Column: Live Execution Status & Log Console -->
        <section
          class="flex min-h-[20rem] flex-col gap-2.5 rounded border border-gray-700 bg-gray-900/90 p-3 lg:col-span-7"
        >
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-amber-300">执行动态</h3>
            <span
              class="rounded px-2 py-0.5 text-xs"
              :class="
                pp.running.value
                  ? 'bg-blue-900/60 text-amber-200'
                  : pp.latestWarning.value
                    ? 'bg-amber-900/50 text-amber-200'
                    : pp.latest.value?.exitCode === 0
                      ? 'bg-green-900/50 text-green-300'
                      : 'bg-gray-800 text-gray-400'
              "
            >
              {{
                pp.running.value
                  ? "运行中"
                  : pp.latestWarning.value
                    ? "部分完成"
                    : pp.latest.value?.exitCode === 0
                      ? "成功"
                      : "就绪"
              }}
            </span>
          </div>

          <!-- Current Phase Banner -->
          <div
            class="flex items-start gap-2.5 rounded border border-gray-700/80 bg-gray-800/70 p-2.5"
          >
            <div class="mt-0.5 text-base">
              <i
                v-if="pp.running.value"
                class="fas fa-spinner fa-spin text-amber-300"
              />
              <i
                v-else-if="
                  pp.latest.value &&
                  pp.latest.value.exitCode === 0 &&
                  !pp.latest.value.cancelled &&
                  !pp.latestWarning.value
                "
                class="fas fa-check-circle text-green-400"
              />
              <i
                v-else-if="pp.latest.value"
                class="fas fa-exclamation-circle text-amber-400"
              />
              <i v-else class="fas fa-terminal text-gray-400" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="truncate text-xs font-semibold text-gray-100">
                {{ phase }}
              </div>
              <div class="mt-0.5 text-[11px] text-gray-400">
                {{
                  pp.running.value
                    ? "后台补丁引擎运行中，请勿启动游戏或移动游戏目录。"
                    : pp.latest.value
                      ? failureText(pp.latest.value) ||
                        pp.latestWarning.value ||
                        `${opName(pp.latest.value.operation)} · ${formatDate(pp.latest.value.startedAt)}`
                      : "选择 POE2 客户端与补丁选项后，点击下方「开始更新物价」。"
                }}
              </div>
            </div>
          </div>

          <!-- Log Toolbar -->
          <div class="flex items-center justify-between text-xs text-gray-400">
            <span><i class="fas fa-terminal mr-1" />运行日志</span>
            <div class="flex items-center gap-3">
              <label class="flex cursor-pointer items-center gap-1">
                <input
                  v-model="followLog"
                  type="checkbox"
                  class="accent-amber-500"
                />
                <span>跟随输出</span>
              </label>
              <button
                type="button"
                class="text-gray-300 hover:text-amber-300 disabled:opacity-40"
                :disabled="!pp.logText.value"
                @click="exportLog(pp.logText.value)"
              >
                导出
              </button>
              <button
                type="button"
                class="text-gray-300 hover:text-amber-300"
                @click="openFolder('logs')"
              >
                打开日志目录
              </button>
            </div>
          </div>

          <!-- Log Output Box -->
          <div
            ref="logEl"
            class="min-h-[12rem] flex-1 overflow-auto rounded border border-gray-700 bg-black/75 p-2.5 font-mono text-[11px] leading-relaxed text-gray-200"
          >
            <pre
              v-if="pp.logText.value"
              class="whitespace-pre-wrap break-all"
              >{{ pp.logText.value }}</pre
            >
            <div
              v-else
              class="flex h-full flex-col items-center justify-center text-center text-gray-500"
            >
              <i class="fas fa-terminal mb-1.5 text-lg" />
              <div class="text-xs font-medium text-gray-400">等待任务开始</div>
              <p class="mt-0.5 text-[11px]">
                完整日志自动保存在本机用户目录，窗口实时显示最新输出。
              </p>
            </div>
          </div>

          <!-- Primary Action Bar -->
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-t border-gray-700 pt-2.5"
          >
            <span class="text-[11px] text-gray-400">
              {{
                pp.running.value
                  ? "写入期间请勿强制结束软件进程"
                  : "价格仅供参考，以游戏内实际交易为准"
              }}
            </span>
            <div class="flex items-center gap-2">
              <button
                v-if="pp.running.value"
                type="button"
                class="rounded border border-amber-500 bg-amber-900/50 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-800/60 disabled:opacity-50"
                :disabled="cancelling"
                @click="openCancelConfirm"
              >
                <i class="fas fa-stop mr-1" />
                {{ cancelling ? "正在停止…" : "停止任务" }}
              </button>
              <template v-else>
                <button
                  type="button"
                  class="rounded border border-gray-600 bg-gray-800 px-3 py-1.5 text-xs text-gray-200 hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
                  :disabled="
                    !pp.state.value.platformSupported ||
                    !pp.state.value.runtimeAvailable ||
                    pp.running.value ||
                    pp.querying.value ||
                    !pp.client.value
                  "
                  @click="openOperationConfirm('restore')"
                >
                  <i class="fas fa-undo mr-1" />还原补丁
                </button>
                <button
                  type="button"
                  class="rounded border border-amber-500/80 bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
                  :disabled="!canUpdate"
                  @click="openOperationConfirm('update')"
                >
                  <i class="fas fa-play mr-1" />开始更新物价
                </button>
              </template>
            </div>
          </div>
        </section>
      </div>
    </template>

    <!-- TAB 2: HISTORY -->
    <section
      v-else-if="activeTab === 'history'"
      class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden rounded border border-gray-700 bg-gray-900/90 p-3"
    >
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-semibold text-amber-300">
          最近 50 次任务记录
        </h3>
        <button
          type="button"
          class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700"
          @click="openFolder('logs')"
        >
          <i class="fas fa-folder-open mr-1" />打开完整日志目录
        </button>
      </div>
      <div
        v-if="pp.state.value.history.length === 0"
        class="flex flex-1 flex-col items-center justify-center text-xs text-gray-500"
      >
        <i class="fas fa-history mb-2 text-2xl" />
        还没有运行记录，完成一次物价更新或还原后会显示在这里。
      </div>
      <div v-else class="flex-1 space-y-1.5 overflow-y-auto pr-1">
        <button
          v-for="item in pp.state.value.history"
          :key="item.runId"
          type="button"
          class="flex w-full items-center justify-between gap-3 rounded border border-gray-700/80 bg-gray-800/70 px-3 py-2 text-left hover:border-amber-400/60"
          @click="historyDetail = item"
        >
          <div class="flex min-w-0 items-center gap-2.5">
            <i
              class="fas text-sm"
              :class="
                warningText(item)
                  ? 'fa-exclamation-circle text-amber-400'
                  : item.exitCode === 0 && !item.cancelled
                    ? 'fa-check-circle text-green-400'
                    : 'fa-times-circle text-red-400'
              "
            />
            <div class="min-w-0">
              <div class="flex items-center gap-2 text-xs font-medium text-gray-100">
                <span>{{ opName(item.operation) }}</span>
                <span
                  class="rounded bg-gray-900 px-1.5 py-0.5 text-[10px] text-amber-300"
                  >{{ item.automatic ? "自动" : "手动" }}</span
                >
              </div>
              <div class="truncate text-[11px] text-gray-400">
                {{ failureText(item) || warningText(item) || item.gameDirectory }}
              </div>
            </div>
          </div>
          <div class="shrink-0 text-right">
            <div class="text-xs font-medium text-gray-200">
              {{ resultStatusLabel(item) }} ·
              {{ (item.durationMs / 1000).toFixed(1) }}s
            </div>
            <div class="text-[11px] text-gray-500">
              {{ formatDate(item.startedAt) }}
            </div>
          </div>
        </button>
      </div>
    </section>

    <!-- TAB 3: AUTO-UPDATE & MAINTENANCE -->
    <section
      v-else
      class="flex flex-1 flex-col gap-3 overflow-y-auto pr-1"
    >
      <!-- Hourly Auto-Update -->
      <div class="rounded border border-gray-700 bg-gray-900/90 p-3">
        <div class="mb-2 flex items-center justify-between">
          <h3 class="text-sm font-semibold text-amber-300">每小时自动更新</h3>
          <input
            type="checkbox"
            class="h-4 w-4 accent-amber-500"
            :checked="pp.settings.value.autoUpdate"
            :disabled="pp.saving.value"
            @change="
              savePatch({
                autoUpdate: ($event.target as HTMLInputElement).checked,
              })
            "
          />
        </div>
        <p class="text-xs leading-relaxed text-gray-300">
          使用当前已保存的补丁配置，成功后间隔 1 小时自动更新；重启和系统休眠唤醒后会自动补更已到期任务。游戏运行或目录占用时每
          2 分钟避让重查，失败按 1、5、15 分钟退避重试。
        </p>
        <div
          class="mt-2.5 rounded border border-gray-700/80 bg-gray-800/70 px-3 py-2 text-xs text-gray-200"
        >
          <div>当前状态：{{ pp.state.value.autoUpdateStatus }}</div>
          <div
            v-if="pp.settings.value.autoUpdate && pp.state.value.nextUpdate"
            class="mt-1 text-amber-300"
          >
            下次计划执行：{{ formatDate(pp.state.value.nextUpdate) }}
          </div>
        </div>
      </div>

      <!-- Local Files & Cleanup -->
      <div class="rounded border border-gray-700 bg-gray-900/90 p-3">
        <h3 class="mb-2.5 text-sm font-semibold text-amber-300">
          本地文件与清理
        </h3>
        <div class="divide-y divide-gray-800">
          <div class="flex items-center justify-between gap-3 py-2">
            <div>
              <div class="text-xs font-medium text-gray-100">运行日志</div>
              <div class="text-[11px] text-gray-400">
                日志自动按 2 MB 轮转，便于排查问题。
              </div>
            </div>
            <button
              type="button"
              class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700"
              @click="openFolder('logs')"
            >
              打开文件夹
            </button>
          </div>
          <div class="flex items-center justify-between gap-3 py-2">
            <div>
              <div class="text-xs font-medium text-gray-100">
                补丁输出与缓存
              </div>
              <div class="text-[11px] text-gray-400">
                游戏目录内的专属还原备份（.poe2-price-patch）是还原依据，请妥善保留。
              </div>
            </div>
            <button
              type="button"
              class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700"
              @click="openFolder('output')"
            >
              查看输出
            </button>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3 py-2">
            <div>
              <div class="text-xs font-medium text-gray-100">
                清理 7 天前旧文件
              </div>
              <div class="text-[11px] text-gray-400">
                保留最近文件、当前日志、全部配置与所有游戏还原备份。
              </div>
            </div>
            <div class="flex gap-2">
              <button
                type="button"
                class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700 disabled:opacity-40"
                :disabled="cleanupDisabled"
                @click="askCleanup('cache')"
              >
                <i class="fas fa-trash-alt mr-1" />清理旧缓存
              </button>
              <button
                type="button"
                class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700 disabled:opacity-40"
                :disabled="cleanupDisabled"
                @click="askCleanup('logs')"
              >
                <i class="fas fa-trash-alt mr-1" />清理旧日志
              </button>
            </div>
          </div>
        </div>
        <div
          v-if="cleanupMessage"
          class="mt-2 rounded border border-green-700/60 bg-green-900/30 px-2.5 py-1.5 text-xs text-green-200"
        >
          {{ cleanupMessage }}
        </div>
      </div>

      <!-- Attribution -->
      <div
        class="rounded border border-gray-700/80 bg-gray-900/70 p-3 text-xs text-gray-400"
      >
        <div class="font-medium text-gray-200">关于内置 POE2 物价补丁引擎</div>
        <p class="mt-1 leading-relaxed">
          本功能整合自开源项目
          <a
            href="https://github.com/weixiao030/poe2_price"
            target="_blank"
            class="text-amber-300 underline"
            >weixiao030/poe2_price</a
          >（免费开源、严禁商业使用），并与 Exiled Exchange 2 Albert 定制版统一通过
          <a
            href="https://github.com/AlbertYm/Exiled-Exchange-2"
            target="_blank"
            class="text-amber-300 underline"
            >AlbertYm/Exiled-Exchange-2</a
          >
          自动更新发布。
        </p>
      </div>
    </section>

    <!-- Palette Editor Modal -->
    <PricePaletteModal
      :open="paletteOpen"
      :palette="pp.settings.value.pricePalette"
      :disabled="configDisabled"
      @close="paletteOpen = false"
      @save="savePalette"
    />

    <!-- Confirmation Modal -->
    <div
      v-if="confirmModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      @click.self="confirmModal = null"
    >
      <div
        class="w-full max-w-md rounded border border-amber-500/70 bg-gray-900 p-4 text-gray-100 shadow-2xl"
      >
        <h3 class="text-sm font-semibold text-amber-300">
          {{ confirmModal.title }}
        </h3>
        <p
          class="mt-2 whitespace-pre-line text-xs leading-relaxed text-gray-300"
        >
          {{ confirmModal.content }}
        </p>
        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            class="rounded border border-gray-600 bg-gray-800 px-3 py-1.5 text-xs text-gray-200 hover:bg-gray-700"
            @click="confirmModal = null"
          >
            {{ confirmModal.cancelText }}
          </button>
          <button
            type="button"
            class="rounded px-3 py-1.5 text-xs font-medium text-white"
            :class="
              confirmModal.danger
                ? 'bg-red-700 hover:bg-red-600'
                : 'bg-blue-600 hover:bg-blue-500'
            "
            @click="runConfirmAction"
          >
            {{ confirmModal.confirmText }}
          </button>
        </div>
      </div>
    </div>

    <!-- History Detail Modal -->
    <div
      v-if="historyDetail"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      @click.self="historyDetail = null"
    >
      <div
        class="flex max-h-[82vh] w-full max-w-3xl flex-col rounded border border-blue-600/70 bg-gray-900 p-4 text-gray-100 shadow-2xl"
      >
        <div
          class="mb-2 flex items-center justify-between border-b border-gray-700 pb-2"
        >
          <div>
            <h3 class="text-sm font-semibold text-amber-300">
              {{ opName(historyDetail.operation) }} ·
              {{ resultStatusLabel(historyDetail) }}
            </h3>
            <div class="text-[11px] text-gray-400">
              {{ formatDate(historyDetail.startedAt) }} ·
              {{ (historyDetail.durationMs / 1000).toFixed(1) }}s ·
              {{ historyDetail.gameDirectory }}
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700"
              @click="
                exportLog(
                  [historyDetail.stdout, historyDetail.stderr]
                    .filter(Boolean)
                    .join('\n\n--- STDERR ---\n'),
                )
              "
            >
              导出日志
            </button>
            <button
              type="button"
              class="rounded px-2 py-1 text-gray-400 hover:text-white"
              @click="historyDetail = null"
            >
              <i class="fas fa-times" />
            </button>
          </div>
        </div>
        <pre
          class="flex-1 overflow-auto whitespace-pre-wrap break-all rounded border border-gray-700 bg-black/75 p-2.5 font-mono text-[11px] leading-relaxed text-gray-200"
          >{{
            [historyDetail.stdout, historyDetail.stderr]
              .filter(Boolean)
              .join("\n\n--- STDERR ---\n") || "(无日志输出)"
          }}</pre
        >
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import {
  computed,
  defineComponent,
  nextTick,
  onMounted,
  ref,
  watch,
} from "vue";
import { Host } from "@/web/background/IPC";
import {
  PRICE_TIERS,
  hasPatchContent,
  hasPriceContent,
  operationFailure,
  operationWarning,
  type OperationResult,
  type PatchOperation,
  type PatchRequest,
  type PatchScope,
  type PricePalette,
  type PricePatchSettings,
  type PriceTier,
} from "@ipc/price-patch";
import { pricePatchApi, usePricePatch } from "./api";
import PricePaletteModal, { priceTierSwatch } from "./PricePaletteModal.vue";

interface ConfirmModalState {
  title: string;
  content: string;
  confirmText: string;
  cancelText: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

const SCOPE_CHOICES: Array<{
  value: PatchScope;
  label: string;
  desc: string;
}> = [
  { value: "all", label: "通货与传奇", desc: "通货与传奇装备参考价格" },
  { value: "currency", label: "通货", desc: "通货与可交易物品" },
  { value: "uniques", label: "传奇", desc: "传奇装备参考价格" },
  { value: "none", label: "仅岛屿传言提示", desc: "不标注通货与传奇价格" },
];

const TIER_LABELS: Record<PriceTier, string> = {
  low: "E 档",
  chaos: "常规 C",
  highChaos: "高价 C",
  divine: "常规 D",
  topDivine: "顶价 D",
};

const TIER_DEFAULT_NAMES: Record<PriceTier, string> = {
  low: "原色",
  chaos: "冷蓝",
  highChaos: "紫色",
  divine: "金色",
  topDivine: "红金渐变",
};

export default defineComponent({
  name: "settings.price_patch",
  components: { PricePaletteModal },
  inheritAttrs: false,
  setup() {
    const pp = usePricePatch();
    const activeTab = ref<"workspace" | "history" | "maintenance">("workspace");
    const manualPath = ref("");
    const showDiscovered = ref(false);
    const searching = ref(false);
    const cancelling = ref(false);
    const paletteOpen = ref(false);
    const followLog = ref(true);
    const logEl = ref<HTMLElement | null>(null);
    const historyDetail = ref<OperationResult | null>(null);
    const confirmModal = ref<ConfirmModalState | null>(null);
    const cleaning = ref(false);
    const cleanupMessage = ref("");
    const notice = ref<{
      kind: "success" | "warning" | "error";
      text: string;
    } | null>(null);

    function showNotice(
      kind: "success" | "warning" | "error",
      text: string,
    ) {
      notice.value = { kind, text };
    }

    async function attempt(action: () => Promise<unknown>) {
      try {
        await action();
      } catch (e) {
        showNotice("error", e instanceof Error ? e.message : String(e));
      }
    }

    watch(
      () => pp.directory.value,
      (dir) => {
        manualPath.value = dir;
      },
      { immediate: true },
    );

    const clientControlsDisabled = computed(
      () =>
        !pp.state.value.platformSupported ||
        !pp.state.value.runtimeAvailable ||
        pp.running.value ||
        pp.querying.value ||
        pp.saving.value ||
        pp.leagueSaving.value,
    );

    const configDisabled = computed(
      () =>
        !pp.state.value.platformSupported ||
        pp.running.value ||
        pp.saving.value,
    );

    const affixColorsDisabled = computed(
      () =>
        configDisabled.value ||
        !pp.settings.value.tabletAffixPrices ||
        !pp.settings.value.poe2PriceColors,
    );

    const canUpdate = computed(
      () =>
        pp.state.value.platformSupported &&
        pp.state.value.runtimeAvailable &&
        Boolean(pp.client.value) &&
        !pp.running.value &&
        !pp.querying.value &&
        !pp.leagueSaving.value &&
        !pp.saving.value &&
        hasPatchContent(pp.settings.value) &&
        (!hasPriceContent(pp.settings.value) ||
          pp.selectedLeague.value === "__auto__" ||
          Boolean(pp.league.value)),
    );

    const cleanupDisabled = computed(
      () =>
        pp.running.value ||
        pp.querying.value ||
        pp.leagueLoading.value ||
        cleaning.value,
    );

    const phase = computed(() => {
      if (!pp.running.value) {
        const last = pp.latest.value;
        if (!last) return "准备就绪";
        if (last.cancelled) return "任务已取消";
        if (last.skipped) return "本轮已跳过";
        if (last.exitCode === 0) {
          return pp.latestWarning.value ? "部分完成" : "操作已完成";
        }
        return "上次任务未完成";
      }
      return (
        pp.logText.value
          .split(/\r?\n/)
          .filter(
            (line) =>
              line.trim() &&
              /==>|进度|正在|提取|生成|校验|下载|安装/.test(line),
          )
          .slice(-1)[0]
          ?.replace(/^==>\s*/, "")
          .slice(0, 90) || "正在执行，请稍候…"
      );
    });

    function scrollLog() {
      if (followLog.value && logEl.value) {
        logEl.value.scrollTop = logEl.value.scrollHeight;
      }
    }

    watch(
      [() => pp.logText.value, followLog, activeTab],
      () => {
        void nextTick(scrollLog);
      },
      { flush: "post" },
    );

    onMounted(() => {
      void pp.init();
    });

    async function savePatch(patch: Partial<PricePatchSettings>) {
      await attempt(() => pp.save(patch));
    }

    async function selectScope(scope: PatchScope) {
      await savePatch(
        scope === "none"
          ? { patchScope: "none", islandRumourHints: true }
          : { patchScope: scope },
      );
    }

    async function enableAllOptions() {
      await savePatch({
        patchScope: "all",
        tabletPrices: true,
        tabletAffixPrices: true,
        tabletAffixColors: true,
        poe2PriceColors: true,
        islandRumourHints: true,
      });
    }

    async function savePalette(palette: PricePalette) {
      await attempt(async () => {
        await pp.save({ pricePalette: palette });
        paletteOpen.value = false;
        showNotice("success", "自定义价签配色已保存，将在下次更新物价时生效。");
      });
    }

    async function applyManualPath() {
      if (!manualPath.value) return;
      await attempt(async () => {
        await pp.selectDirectory(manualPath.value);
        showDiscovered.value = false;
      });
    }

    async function browseDirectory() {
      await attempt(async () => {
        const picked = await pricePatchApi.pickGameDirectory();
        if (picked) {
          await pp.selectDirectory(picked);
          showDiscovered.value = false;
        }
      });
    }

    async function browseFile() {
      await attempt(async () => {
        const picked = await pricePatchApi.pickGameFile();
        if (picked) {
          await pp.selectDirectory(picked);
          showDiscovered.value = false;
        }
      });
    }

    async function discoverClients() {
      searching.value = true;
      await attempt(async () => {
        const found = await pp.discover();
        showDiscovered.value = true;
        if (!found.length) {
          showNotice("warning", "未自动发现 POE2 客户端，可手动选择目录或游戏文件。");
        }
      });
      searching.value = false;
    }

    async function chooseDiscovered(targetPath: string) {
      await attempt(async () => {
        await pp.selectDirectory(targetPath);
        showDiscovered.value = false;
      });
    }

    function onLeagueChange(event: Event) {
      const value = (event.target as HTMLSelectElement).value;
      void pp.selectLeague(value);
    }

    async function executeRequest(request: PatchRequest) {
      activeTab.value = "workspace";
      await attempt(async () => {
        const result = await pp.run(request);
        if (result.cancelled) {
          showNotice("warning", "任务已停止，请确认游戏文件完整性。");
        } else if (operationWarning(result)) {
          showNotice("warning", operationWarning(result)!);
        } else if (result.exitCode === 0) {
          showNotice("success", `${opName(request.operation)}完成。`);
        } else {
          showNotice(
            "error",
            operationFailure(result) || "操作未完成，请查看运行日志。",
          );
        }
      });
    }

    function openOperationConfirm(operation: PatchOperation) {
      let request: PatchRequest;
      try {
        request = pp.prepareRequest(operation);
      } catch (e) {
        showNotice("warning", e instanceof Error ? e.message : String(e));
        return;
      }
      confirmModal.value = {
        title: operation === "update" ? "确认更新 POE2 物价补丁" : "确认还原 POE2 补丁",
        content:
          `${pp.client.value?.displayName || ""}\n${request.gameDirectory}\n\n` +
          (operation === "restore"
            ? `将用该客户端的专属还原基线还原补丁。${
                pp.settings.value.autoUpdate
                  ? "每小时自动更新仍保持开启，下一轮会按当前保存的配置重新应用补丁。"
                  : ""
              }\n\n请确认已完全关闭 POE2 游戏与启动器。`
            : "将按当前配置获取所选赛季行情，清理已关闭项目的旧标注，并写入当前 POE2 游戏客户端。\n\n请确认已完全关闭 POE2 游戏与启动器。"),
        confirmText: "确认执行",
        cancelText: "返回",
        onConfirm: () => {
          void executeRequest(request);
        },
      };
    }

    function openCancelConfirm() {
      const runId = pp.state.value.active?.runId;
      if (!runId) return;
      confirmModal.value = {
        title: "停止当前补丁任务？",
        content:
          "如果正在写入游戏文件，强制停止可能留下未完成的补丁。停止后请先尝试「还原补丁」；若无法还原，请使用游戏平台校验文件完整性。",
        confirmText: "停止任务",
        cancelText: "继续等待",
        danger: true,
        onConfirm: async () => {
          if (pp.state.value.active?.runId !== runId) return;
          cancelling.value = true;
          try {
            const stopped = await pricePatchApi.cancelOperation(runId);
            if (!stopped) {
              showNotice("error", "无法停止后台进程，请等待任务结束。");
            }
          } finally {
            cancelling.value = false;
          }
        },
      };
    }

    function askCleanup(kind: "cache" | "logs") {
      confirmModal.value = {
        title: kind === "logs" ? "清理 7 天前旧日志？" : "清理 7 天前旧缓存？",
        content:
          "将清理 7 天前的历史文件，并保留最近文件、当前日志、全部配置与游戏目录内的所有还原备份。此操作无法撤销。",
        confirmText: "确认清理",
        cancelText: "取消",
        danger: true,
        onConfirm: async () => {
          cleaning.value = true;
          try {
            const res = await pricePatchApi.cleanupFiles(kind, true);
            const mb = (res.bytes / 1024 / 1024).toFixed(2);
            cleanupMessage.value = `已清理 ${res.files} 个文件，释放 ${mb} MB${
              res.skipped ? `（${res.skipped} 项受保护或占用已跳过）` : ""
            }。`;
            showNotice("success", cleanupMessage.value);
          } catch (e) {
            showNotice("error", e instanceof Error ? e.message : String(e));
          } finally {
            cleaning.value = false;
          }
        },
      };
    }

    function runConfirmAction() {
      const modal = confirmModal.value;
      confirmModal.value = null;
      if (modal) void modal.onConfirm();
    }

    async function openFolder(kind: "logs" | "output") {
      await attempt(() => pricePatchApi.openFolder(kind));
    }

    async function exportLog(content: string) {
      await attempt(async () => {
        const exported = await pricePatchApi.exportLog(content);
        if (exported) showNotice("success", "日志已导出。");
      });
    }

    function opName(op: PatchOperation): string {
      return op === "restore" ? "还原补丁" : "更新物价";
    }

    function resultStatusLabel(item: OperationResult): string {
      if (item.cancelled) return "已停止";
      if (item.skipped) return "已跳过";
      if (operationWarning(item)) return "部分完成";
      return item.exitCode === 0 ? "成功" : "失败";
    }

    function formatDate(iso: string): string {
      return new Date(iso).toLocaleString("zh-CN", { hour12: false });
    }

    return {
      pp,
      PRICE_TIERS,
      scopeChoices: SCOPE_CHOICES,
      tierLabels: TIER_LABELS,
      tierDefaultNames: TIER_DEFAULT_NAMES,
      priceTierSwatch,
      isElectronOverlay: Host.isElectron,
      activeTab,
      manualPath,
      showDiscovered,
      searching,
      cancelling,
      paletteOpen,
      followLog,
      logEl,
      historyDetail,
      confirmModal,
      cleanupMessage,
      notice,
      clientControlsDisabled,
      configDisabled,
      affixColorsDisabled,
      canUpdate,
      cleanupDisabled,
      phase,
      savePatch,
      selectScope,
      enableAllOptions,
      savePalette,
      applyManualPath,
      browseDirectory,
      browseFile,
      discoverClients,
      chooseDiscovered,
      onLeagueChange,
      openOperationConfirm,
      openCancelConfirm,
      askCleanup,
      runConfirmAction,
      openFolder,
      exportLog,
      opName,
      resultStatusLabel,
      formatDate,
      warningText: operationWarning,
      failureText: operationFailure,
    };
  },
});
</script>
