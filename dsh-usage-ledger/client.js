/**
 * DSH registers one self-contained browser factory and supplies React.
 * All requests are relative to the host, using the /usage-ledger/api envelope.
 */
window.__ModuleLoader__.load({
  id: 'dsh-usage-ledger',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const LOCALE_NS = 'usageLedger'

    const zh = {
      nav: "使用统计", tab: "用量", back: "返回", loading: "加载中…", loadError: "加载失败", retry: "重试", empty: "暂无数据",
      na: "—", degraded: "明细暂不可用，显示历史汇总", backfill: "正在回填历史数据", sumTitle: "历史总览", totalTokens: "累计 Tokens",
      todayTokens: "今日消耗", requests: "请求数", failures: "失败", errorRate: "错误率", cacheHit: "缓存命中率",
      avgTtft: "平均首字等待", decodeSpeed: "解码速度", streak: "连续活跃", streakUnit: "天", peakDay: "单日峰值",
      activeDays: "活跃天数", inputTok: "未缓存输入", outputTok: "输出", cacheReadTok: "缓存读", cacheWriteTok: "缓存写",
      turns: "轮次", toolCalls: "工具调用", dailyTitle: "每日用量", rToday: "今天", r7: "7 天", r30: "30 天", r90: "90 天",
      heatTitle: "活跃热力图", less: "少", more: "多", donutTitle: "模型占比", other: "其他", toolsTitle: "工具分布",
      tName: "工具", tCalls: "次数", tFail: "失败率", tAvg: "平均耗时", sessTitle: "会话", sName: "名称", sKind: "类型",
      sDays: "活跃时间", sReq: "请求", sTok: "Tokens", kindMain: "主会话", kindSub: "子代理", kindWorkflow: "工作流",
      svTotals: "会话用量", svDegraded: "明细暂不可用，显示已保存的历史汇总。", svLive: "实时更新", svAsOf: "更新于", svRefresh: "刷新",
      svChildren: "子会话", svModels: "模型", svModel: "模型", svHit: "命中率", svUnknownModel: "未知模型",
      svNoChildren: "暂无子会话", svNoModels: "暂无模型数据", svTokSpeed: "生成速度", svScope: "本会话与所有子代理的历史累计用量",
      currentContextTitle: "当前上下文", contextUsedShort: "上下文已用", statsTitle: "历史消耗构成", statsTotal: "总用量",
      statsCacheHit: "缓存命中", statsIncludesThinking: "含思考", bucketSystemPrompt: "系统提示词", bucketUser: "用户消息",
      bucketSkill: "技能注入", bucketToolResult: "工具结果", bucketToolDef: "工具定义", bucketInjected: "注入内容",
      bucketAssistant: "助手消息", bucketOutput: "输出", tokPerS: "t/s", recordFail: "条写入失败", hourly: "分时用量",
      copy: "复制完整数值", copied: "已复制", copyFailed: "复制失败", reasoning: "思考", keys: "使用方向键查看各时点数据",
      trends: "模型用量", range: "时间范围", prev: "上一页", next: "下一页", recent: "最近活跃", tokens: "用量优先",
      search: "搜索会话名称或 ID", estimate: "估算值", promptBilled: "最近一次请求的实际输入",
      estimateHint: "≈ 根据当前上下文估算，分类占比按估算量计算。", promptHint: "已用量取最近一次请求的实际输入，≈ 为当前上下文分类估算。",
      billedHint: "总用量来自计费记录。≈ 为估算值，输出含思考。", detailScope: "明细保留期内", kvError: "历史汇总暂不可用",
      scanError: "部分历史数据回填失败", partial: "部分会话日志暂不可读，消耗构成和生成速度数据可能不完整。", allTime: "全部时间",
    }
    const en = {
      nav: "Usage statistics", tab: "Usage", back: "Back", loading: "Loading…", loadError: "Failed to load",
      retry: "Retry", empty: "No data yet", na: "—",
      degraded: "Details unavailable. Showing historical totals", backfill: "Backfilling history",
      sumTitle: "All-time overview", totalTokens: "Lifetime tokens", todayTokens: "Today",
      requests: "Requests", failures: "Failures", errorRate: "Error rate", cacheHit: "Cache hit rate",
      avgTtft: "Avg TTFT", decodeSpeed: "Decode speed", streak: "Active streak", streakUnit: "d",
      peakDay: "Peak day", activeDays: "Active days", inputTok: "Uncached input", outputTok: "Output",
      cacheReadTok: "Cache read", cacheWriteTok: "Cache write", turns: "Turns", toolCalls: "Tool calls",
      dailyTitle: "Daily usage", rToday: "Today", r7: "7d", r30: "30d", r90: "90d",
      heatTitle: "Activity heatmap", less: "Less", more: "More", donutTitle: "Model share", other: "Other",
      toolsTitle: "Tool usage", tName: "Tool", tCalls: "Calls", tFail: "Failure rate", tAvg: "Avg duration",
      sessTitle: "Sessions", sName: "Name", sKind: "Kind", sDays: "Active span", sReq: "Requests",
      sTok: "Tokens", kindMain: "Main", kindSub: "Subagent", kindWorkflow: "Workflow",
      svTotals: "Session usage", svDegraded: "Details unavailable. Showing saved historical totals.",
      svLive: "Live", svAsOf: "Updated", svRefresh: "Refresh", svChildren: "Sub-sessions", svModels: "Models",
      svModel: "Model", svHit: "Hit", svUnknownModel: "Unknown model", svNoChildren: "No sub-sessions",
      svNoModels: "No model data", svTokSpeed: "Speed",
      svScope: "Lifetime usage for this session and all its subagents",
      currentContextTitle: "Current context", contextUsedShort: "context used", statsTitle: "Usage breakdown",
      statsTotal: "Total tokens", statsCacheHit: "Cache hit", statsIncludesThinking: "incl. thinking",
      bucketSystemPrompt: "System prompt", bucketUser: "User messages", bucketSkill: "Skill injection",
      bucketToolResult: "Tool results", bucketToolDef: "Tool definitions", bucketInjected: "Injected content",
      bucketAssistant: "Assistant messages", bucketOutput: "Output", tokPerS: "t/s",
      recordFail: "write failures", hourly: "Hourly usage", copy: "Copy exact value", copied: "Copied",
      copyFailed: "Could not copy", reasoning: "Reasoning", keys: "Use the arrow keys to inspect values",
      trends: "Model usage", range: "Date range", prev: "Previous", next: "Next", recent: "Recent",
      tokens: "Top usage", search: "Search by name or ID", estimate: "Estimate",
      promptBilled: "Last billed prompt",
      estimateHint: "≈ Estimated from the current context. Shares use estimated counts.",
      promptHint: "Usage reflects the last billed prompt. ≈ marks estimated current context categories.",
      billedHint: "Total reflects billed usage. ≈ marks estimates. Output includes reasoning.",
      detailScope: "Within detail retention", kvError: "Historical totals unavailable",
      scanError: "Some history could not be imported",
      partial: "Some session logs were unavailable. Usage breakdowns and response rates may be incomplete.",
      allTime: "All time",
    }

    // t is bound in apply() before any component renders.
    let t = (k) => k

    // Queries share an HTTP operation until the last consumer detaches.
    // Contents are retained only by mounted readers. No session log cache lives in the web view.
    const Active = React.createContext(true)
    const pending = new Map()
    function subscribe(method, payload) {
      const key = method + payload
      let job = pending.get(key)
      if (!job) {
        const controller = new AbortController()
        job = { controller, readers: 0 }
        job.reply = fetch(`usage-ledger/api/${method}`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: payload, signal: controller.signal,
        }).then((response) => response.json()).then((wire) => {
          if (!wire?.ok) throw new Error(wire?.error?.message || t('loadError'))
          return wire.value
        }).finally(() => {
          if (pending.get(key) === job) pending.delete(key)
        })
        pending.set(key, job)
      }
      job.readers++
      return {
        reply: job.reply,
        release() {
          job.readers--
          // Effect cleanup and its replacement can occur in the same commit.
          // Keep the in-flight request when a manual refresh reattaches.
          if (job.readers === 0 && pending.get(key) === job) queueMicrotask(() => {
            if (job.readers !== 0 || pending.get(key) !== job) return
            pending.delete(key)
            job.controller.abort()
          })
        },
      }
    }

    function sameValue(a, b) {
      if (a === b) return true
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
      if (Array.isArray(a) !== Array.isArray(b)) return false
      const keys = Object.keys(a)
      return keys.length === Object.keys(b).length && keys.every((key) => sameValue(a[key], b[key]))
    }

    // Inactive panes can remain mounted by the host. Watch the actual element
    // as well as document visibility, without pausing data collection on the server.
    function Pane({ className, children }) {
      const root = React.useRef(null)
      const [active, setActive] = React.useState(false)
      React.useLayoutEffect(() => {
        const node = root.current
        const sync = () => setActive(!document.hidden && node.getClientRects().length > 0 && node.clientWidth > 0)
        sync()
        document.addEventListener('visibilitychange', sync)
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null
        observer?.observe(node)
        return () => {
          observer?.disconnect()
          document.removeEventListener('visibilitychange', sync)
        }
      }, [])
      return h('div', { className, ref: root },
        h('style', null, CSS),
        h(Active.Provider, { value: active }, children))
    }

    function useRead(method, body, tick = 0) {
      const active = React.useContext(Active)
      const payload = JSON.stringify(body)
      const [retryCount, retry] = React.useReducer((n) => n + 1, 0)
      const [saved, save] = React.useState(null)
      const previous = React.useRef(null)
      const state = saved?.payload === payload ? saved : null

      React.useEffect(() => {
        if (!active || !method) return undefined
        let running = true
        let timer
        let request
        let idle = 0
        const read = async () => {
          if (document.hidden || !running) return
          request = subscribe(method, payload)
          let next
          try {
            const result = await request.reply
            if (!running) return
            const old = previous.current
            const unchanged = old?.payload === payload && sameValue(old.data, result)
            const data = unchanged ? old.data : result
            idle = unchanged ? idle + 1 : 0
            const received = { payload, data, at: Date.now(), error: null }
            previous.current = received
            save(received)
            if (method === 'session') next = idle === 0 ? 2000 : idle === 1 ? 4000 : 8000
            if (method === 'status' && data.backfill?.running) next = 1000
          } catch (error) {
            if (!running || error?.name === 'AbortError') return
            save((last) => ({ ...(last?.payload === payload ? last : {}), payload, error }))
            if (method === 'session' || method === 'status') next = 8000
          }
          if (next && running) timer = setTimeout(read, next)
        }
        read()
        return () => {
          running = false
          clearTimeout(timer)
          request?.release()
        }
      }, [active, method, payload, tick, retryCount])
      return { data: state?.data, at: state?.at, error: state?.error, retry, pending: !state, lastData: saved?.data }
    }

    // A single measurement per chart, including on host sidebar resizes.
    function useWidth() {
      const ref = React.useRef(null)
      const [width, setWidth] = React.useState(0)
      React.useLayoutEffect(() => {
        const node = ref.current
        const measure = () => setWidth(node.clientWidth)
        measure()
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(measure)
        observer.observe(node)
        return () => observer.disconnect()
      }, [])
      return [ref, width]
    }

    const fmtInt = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : t('na'))
    const fmtTok = (n) => {
      if (typeof n !== 'number' || !Number.isFinite(n)) return t('na')
      if (n >= 1e12) return `${(n / 1e12).toFixed(1)}T`
      if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`
      if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
      if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`
      return String(Math.round(n))
    }
    const fmtMs = (ms) => {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return t('na')
      if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`
      return `${Math.round(ms)}ms`
    }
    const fmtPct = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(1)}%` : t('na'))
    const fmtSpeed = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${(v >= 10000 ? fmtTok(v) : v.toFixed(1))} ${t('tokPerS')}` : t('na'))
    const pad2 = (n) => String(n).padStart(2, '0')
    // live-header clock for the session tab's "as of" poll stamp: HH:MM:SS
    const fmtClock = (ms) => {
      const d = new Date(ms)
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
    }
    const fmtCount = (n) => n >= 1000000 ? fmtTok(n) : fmtInt(n)
    const fmtShare = (fraction) => fraction > 0 && fraction < 0.0005 ? '<0.1%' : fmtPct(fraction * 100)
    const fmtAxis = (n) => n < 10 ? String(Math.round(n * 100) / 100) : fmtTok(n)
    const spanLabel = ({ from, to }) => !from || !to ? t('na') : from === to ? to : from + ' – ' + to

    // Only the chart palette is local. Host theme tokens drive the panel surfaces.
    const CSS = `
.ul-page,.ul-session{
  --ul-fg:var(--dsw-alias-label-primary,CanvasText);
  --ul-muted:var(--dsw-alias-label-secondary,GrayText);
  --ul-border:var(--dsw-alias-border-l2,color-mix(in srgb,currentColor 14%,transparent));
  --ul-surface:var(--dsw-alias-bg-layer-1,Canvas);
  --ul-tint:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--ul-fg) 5%,transparent));
  --ul-accent:var(--dsw-alias-brand-primary,#365de5);
  --ul-good:var(--dsw-alias-state-success-primary,#148564);
  --ul-warn:var(--dsw-alias-state-error-primary,#bb3948);
  container-type:inline-size;min-width:0;width:100%;box-sizing:border-box;
  font:inherit;color:var(--ul-fg);font-variant-numeric:tabular-nums;line-height:1.45
}
body[data-ds-dark-theme] :is(.ul-page,.ul-session){--ul-accent:var(--dsw-alias-brand-primary,#91a7ff);--ul-good:var(--dsw-alias-state-success-primary,#56cba7);--ul-warn:var(--dsw-alias-state-error-primary,#ff949c)}
.ul-page{height:100%;overflow:auto}
.ul-panel,.ul-svPage{width:100%;max-width:1192px;box-sizing:border-box;margin:0 auto;padding:24px clamp(14px,3.5cqi,42px) 36px;display:flex;flex-direction:column;gap:16px}
:is(.ul-panel,.ul-svPage) *{box-sizing:border-box}
:is(.ul-panel,.ul-svPage) button{font:inherit;color:inherit;background:transparent;padding:0;border:0;border-radius:7px;cursor:pointer;line-height:1.4}
:is(.ul-panel,.ul-svPage) button:hover{background:var(--ul-tint)}
:is(.ul-panel,.ul-svPage) button:disabled{opacity:.45;cursor:default}
:is(.ul-panel,.ul-svPage) :focus-visible{outline:2px solid var(--ul-accent);outline-offset:2px}
.ul-head,.ul-actions,.ul-heading,.ul-toolbar,.ul-heatLegend,.ul-row,.ul-pages{display:flex;align-items:center;gap:9px}
.ul-head,.ul-toolbar,.ul-pages{flex-wrap:wrap;justify-content:space-between}
.ul-heading{margin:0;font-size:21px;font-weight:650;letter-spacing:-.4px}
.ul-actions,.ul-muted,.ul-note,.ul-pages{font-size:12px;color:var(--ul-muted)}
.ul-muted{font-weight:400;letter-spacing:normal}
.ul-head .ul-back,.ul-actions .ul-refresh,.ul-pages button,.ul-row .ul-sort,.ul-error button{display:inline-flex;justify-content:center;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--ul-border);background:var(--ul-surface);color:var(--ul-fg);font-size:12px}
.ul-head .ul-back{padding:7px}
.ul-refresh svg,.ul-back svg,.ul-chevron{width:15px;height:15px}
.ul-liveDot{display:inline-flex;height:7px;width:7px;background:var(--ul-good);border-radius:50%}
.ul-error,.ul-banner{display:flex;gap:9px;align-items:center;overflow-wrap:anywhere;font-size:12px;color:var(--ul-warn)}
.ul-banner{background:color-mix(in srgb,var(--ul-accent) 7%,transparent);padding:9px 14px;border-radius:8px;color:var(--ul-fg)}
.ul-note{display:grid;place-content:center;min-height:64px}
.ul-secTitle{display:flex;align-items:center;gap:7px;font-size:14px;line-height:1.4;font-weight:600;margin:0}
.ul-chartCard,.ul-foldCard,.ul-band{min-width:0;border-radius:13px;border:1px solid var(--ul-border);background:var(--ul-surface)}
.ul-chartCard{display:flex;flex-direction:column;gap:14px;padding:18px 20px;position:relative}
.ul-band{display:grid;grid-template-columns:repeat(var(--ul-columns,4),minmax(0,1fr));gap:1px;background:var(--ul-border);position:relative;isolation:isolate}
.ul-bandItem{position:relative;padding:15px 19px;min-width:0;background:var(--ul-surface)}
.ul-bandItem:first-child{border-top-left-radius:12px}
.ul-bandItem:last-child{border-bottom-right-radius:12px}
.ul-summary{container-type:inline-size;--ul-pad:12px}
.ul-summary .ul-bandItem{padding-inline:var(--ul-pad)}
.ul-summary[data-cols="8"] .ul-bandItem:last-child,
.ul-summary[data-cols="4"] .ul-bandItem:nth-child(4),
.ul-summary[data-cols="2"] .ul-bandItem:nth-child(2),
.ul-summary[data-cols="1"] .ul-bandItem:first-child{border-top-right-radius:12px}
.ul-summary[data-cols="8"] .ul-bandItem:first-child,
.ul-summary[data-cols="4"] .ul-bandItem:nth-last-child(4),
.ul-summary[data-cols="2"] .ul-bandItem:nth-last-child(2),
.ul-summary[data-cols="1"] .ul-bandItem:last-child{border-bottom-left-radius:12px}
/* Intrinsic widths stay independent of the chosen column count. Only wrap
   text when even a full-width cell is too small for the value. */
.ul-summary :is(.ul-cardLabel,.ul-cardValue){width:max-content;max-width:calc(100cqi - 2 * var(--ul-pad));overflow-wrap:anywhere}
.ul-summary .ul-cardLabel svg{flex:none}
.ul-summary .ul-cardValue .ul-value{display:inline-block;margin:0;padding:0;white-space:normal;overflow-wrap:anywhere}
.ul-cardLabel{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--ul-muted)}
.ul-cardLabel svg{width:15px;height:15px;color:var(--ul-accent)}
.ul-cardValue{font-size:24px;font-weight:600;line-height:1.35;margin-top:5px;letter-spacing:-.5px}
.ul-bandItem:first-child .ul-cardValue{color:var(--ul-accent)}
.ul-bandItem:focus-within,.ul-bandItem:hover{z-index:3}
.ul-cardSub{font-size:11px;color:var(--ul-muted);margin-top:3px}
.ul-bandItem .ul-value{font-weight:600;letter-spacing:inherit}
.ul-panel .ul-value,.ul-svPage .ul-value{display:inline-flex;align-items:center;max-width:100%;padding:0 2px;margin-left:-2px;cursor:copy;text-align:left;white-space:nowrap;font-variant-numeric:tabular-nums}
.ul-toast{position:fixed;z-index:80;left:50%;bottom:16px;transform:translateX(-50%);padding:7px 13px;border-radius:9px;font-size:12px;box-shadow:0 4px 22px #0002;background:var(--ul-fg);color:var(--ul-surface);pointer-events:none}
.ul-trends [aria-busy=true]{opacity:.55;pointer-events:none}
.ul-trends{display:flex;flex-direction:column;gap:11px}
.ul-mixGrid,.ul-grid{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}
.ul-mixGrid{grid-template-columns:minmax(0,1.95fr) minmax(300px,1fr)}
.ul-legend,.ul-seg{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:12px}
.ul-seg{gap:1px;border:1px solid var(--ul-border);border-radius:9px;padding:3px;background:var(--ul-surface)}
.ul-seg .ul-segBtn{padding:4px 12px;border-radius:6px;color:var(--ul-muted)}
.ul-seg .ul-segActive,.ul-seg .ul-segActive:hover{background:color-mix(in srgb,var(--ul-accent) 12%,transparent);color:var(--ul-accent);font-weight:600}
.ul-chartWrap,.ul-heatWrap,.ul-bandItem,.ul-donutRow{position:relative;min-width:0}
.ul-chartWrap{flex:1;display:flex;align-items:center}
.ul-chart,.ul-heat{display:block;width:100%;font-size:11px;color:var(--ul-muted);overflow:visible}
.ul-chart text,.ul-heat text{fill:currentColor}
.ul-chart{height:190px}
.ul-gridLine{stroke:var(--ul-border);stroke-width:1;stroke-dasharray:3 3}
.ul-rateLine{stroke:var(--ul-muted);stroke-width:1.25;stroke-dasharray:4 4}
.ul-legend .ul-chip{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;padding:4px 6px;color:var(--ul-muted)}
.ul-chip[aria-pressed=false] .ul-ellipsis{text-decoration:line-through}
.ul-chip[aria-pressed=false] .ul-swatch{opacity:.25}
.ul-ellipsis{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0}
.ul-tipDot,.ul-swatch{display:inline-block;height:9px;width:9px;flex:0 0 auto;border-radius:3px;vertical-align:middle}
.ul-dash{border-top:1.5px dashed var(--ul-muted);width:14px}
.ul-tip{position:absolute;z-index:12;pointer-events:none;width:max-content;min-width:min(130px,100%);max-width:min(290px,100%);padding:10px 12px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,var(--ul-surface));border:1px solid var(--ul-border);box-shadow:0 5px 20px #0002;font-size:12px;line-height:1.55;color:var(--ul-fg);overflow-wrap:anywhere}
.ul-bandItem .ul-tip{max-width:min(290px,82cqi);left:0;top:calc(100% - 5px)}
.ul-bandItem:nth-child(even) .ul-tip{left:auto;right:0}
.ul-summary .ul-tip{max-width:min(290px,200%,100cqi)}
.ul-summary .ul-tipRow strong{white-space:normal;overflow-wrap:anywhere}
.ul-tipRow{display:flex;align-items:center;gap:7px;color:var(--ul-muted)}
.ul-tipRow strong{margin-left:auto;white-space:nowrap;color:var(--ul-fg);font-weight:500}
.ul-tipTitle{font-weight:600}
.ul-tableScroll{max-width:100%;overflow:auto;scrollbar-width:thin}
.ul-heat{display:block;overflow:hidden}
.ul-page .ul-loadFailed{padding:20px;justify-content:center;background:var(--ul-surface);border-radius:10px;border:1px solid var(--ul-border)}
.ul-heatLegend{gap:4px;font-size:11px;color:var(--ul-muted)}
.ul-heatKey{display:block;width:11px;height:11px;border-radius:3px}
.ul-heat0{--ul-heat:color-mix(in srgb,var(--ul-fg) 8%,transparent)}
.ul-heat1{--ul-heat:color-mix(in srgb,var(--ul-accent) 26%,transparent)}
.ul-heat2{--ul-heat:color-mix(in srgb,var(--ul-accent) 48%,transparent)}
.ul-heat3{--ul-heat:color-mix(in srgb,var(--ul-accent) 72%,transparent)}
.ul-heat4{--ul-heat:var(--ul-accent)}
.ul-heatKey{background:var(--ul-heat)}
.ul-heat rect[data-idx]{fill:var(--ul-heat)}
.ul-heat rect[data-idx]:hover{stroke:var(--ul-fg)}
.ul-donutRow{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:12px}
.ul-ring{position:relative;flex:none;width:138px;max-width:100%}
.ul-ring svg{display:block;width:100%;height:auto}
.ul-ring circle{transition:opacity .12s}
.ul-ringCenter{position:absolute;inset:0;display:grid;align-content:center;justify-items:center;pointer-events:none}
.ul-ringCenter b{font-size:18px;font-weight:600;letter-spacing:-.3px}
.ul-ringCenter small{font-size:11px;color:var(--ul-muted)}
.ul-donutLegend{display:flex;flex-direction:column;gap:1px;width:100%;min-width:0}
.ul-donutLegend .ul-donutItem{display:grid;grid-template-columns:9px minmax(0,1fr) auto auto;gap:7px;align-items:center;padding:2px 4px;font-size:12px;text-align:left}
.ul-donutItem .ul-muted{min-width:43px;text-align:right}
.ul-foldCard{align-self:start}
.ul-foldCard .ul-foldHead{display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;padding:14px 18px;border-radius:12px;font-size:14px;font-weight:600}
.ul-chevron{color:var(--ul-muted);transition:transform .15s}
.ul-foldHead[aria-expanded=true] .ul-chevron{transform:rotate(90deg)}
.ul-foldBody{display:grid;gap:12px;grid-template-columns:minmax(0,1fr);padding:0 18px 14px}
.ul-query{min-width:0;flex:1;font:inherit;font-size:12px;padding:6px 9px;border-radius:7px;color:var(--ul-fg);background:var(--ul-surface);border:1px solid var(--ul-border)}
.ul-tableScroll{max-height:370px}
.ul-table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;line-height:1.5}
.ul-table th,.ul-table td{padding:7px 6px;text-align:right;white-space:nowrap}
.ul-table th{position:sticky;top:0;background:var(--ul-surface);z-index:1;font-weight:500;color:var(--ul-muted);box-shadow:inset 0 -1px var(--ul-border)}
.ul-table td{border-bottom:1px solid color-mix(in srgb,var(--ul-border) 55%,transparent)}
.ul-table tr:last-child td{border:0}
.ul-table th:first-child,.ul-table td:first-child{text-align:left;padding-left:0}
.ul-table td:first-child .ul-ellipsis{display:block;max-width:175px}
.ul-table th:last-child,.ul-table td:last-child{padding-right:0}
.ul-table tbody tr:hover{background:var(--ul-tint)}
.ul-bar{display:inline-block;width:58px;height:5px;border-radius:4px;margin-right:8px;vertical-align:middle;background:var(--ul-tint)}
.ul-bar i{display:block;height:100%;border-radius:4px;background:var(--ul-accent)}
.ul-session .ul-cardValue{font-size:21px}
.ul-session .ul-band{grid-template-columns:repeat(6,minmax(0,1fr))}
.ul-session .ul-bandItem{border-radius:0;padding:14px}
.ul-session .ul-bandItem:first-child{border-radius:12px 0 0 12px}
.ul-session .ul-bandItem:last-child{border-radius:0 12px 12px 0}
.ul-scope{margin:3px 0 0;color:var(--ul-muted);font-size:12px}
.ul-usageRow{display:flex;align-items:baseline;justify-content:space-between;gap:6px;flex-wrap:wrap}
.ul-usageRow strong{font-size:20px;font-weight:600}
.ul-stack{height:10px;display:flex;overflow:hidden;border-radius:5px;background:var(--ul-tint)}
.ul-usageBody{display:flex;align-items:center;gap:18px;flex:1}
.ul-usageList{display:grid;gap:5px 20px;grid-template-columns:repeat(2,minmax(0,1fr));min-width:0;flex:1}
.ul-usageBody .ul-usageList{grid-template-columns:1fr}
.ul-usageItem{display:grid;grid-template-columns:8px minmax(0,1fr) auto auto;align-items:center;gap:7px;font-size:12px}
.ul-usageItem .ul-muted{min-width:44px;text-align:right}
.ul-usageItem .ul-tipDot{width:8px;height:8px}
.ul-usageList .ul-ellipsis{white-space:normal;overflow-wrap:anywhere}
.ul-usageBody .ul-ring{width:130px}

@container (max-width:1060px){
  .ul-session .ul-band{grid-template-columns:repeat(3,minmax(0,1fr))}
  .ul-session .ul-bandItem:is(:first-child,:last-child){border-radius:0}
  .ul-session .ul-bandItem:first-child{border-top-left-radius:12px}
  .ul-session .ul-bandItem:last-child{border-bottom-right-radius:12px}
  .ul-session .ul-bandItem:nth-child(3){border-top-right-radius:12px}
  .ul-session .ul-bandItem:nth-child(4){border-bottom-left-radius:12px}
  .ul-session .ul-grid{grid-template-columns:minmax(0,1fr)}
}
@container (max-width:900px){
  .ul-mixGrid,.ul-grid{grid-template-columns:minmax(0,1fr)}
  .ul-donutRow{flex-direction:row;gap:24px}
  .ul-donutLegend{max-width:420px}
  .ul-chartCard{padding:16px}
  .ul-bandItem{padding:12px}
  .ul-cardValue{font-size:21px}
}
@container (max-width:640px){
  .ul-panel,.ul-svPage{padding:16px 12px 24px;gap:12px}
  .ul-session .ul-band{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ul-session .ul-bandItem:nth-child(n){border-radius:0}
  .ul-session .ul-bandItem:first-child{border-top-left-radius:12px}
  .ul-session .ul-bandItem:nth-child(2){border-top-right-radius:12px}
  .ul-session .ul-bandItem:nth-last-child(2){border-bottom-left-radius:12px}
  .ul-session .ul-bandItem:last-child{border-bottom-right-radius:12px}
  .ul-usageList{grid-template-columns:1fr}
  .ul-seg .ul-segBtn{padding:4px 9px}
  .ul-cardValue,.ul-session .ul-cardValue{font-size:19px}
  .ul-head .ul-heading{font-size:18px}
  .ul-chartCard{padding:14px}
}
@container (max-width:450px){
  .ul-head,.ul-actions{gap:6px}
  .ul-usageBody,.ul-donutRow{flex-direction:column;gap:12px}
  .ul-usageBody .ul-usageList{width:100%}
  .ul-usageBody .ul-ring,.ul-donutRow .ul-ring{width:125px}
  .ul-session .ul-bandItem{padding:10px}
  .ul-cardLabel{gap:4px}
}
@media (prefers-reduced-motion:reduce){.ul-ring circle,.ul-chevron{transition:none}}
`

    const CARD_ICON_D = {
      requests: 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18', // '#'
      tokens: 'M4 8c0-2.2 3.6-4 8-4s8 1.8 8 4-3.6 4-8 4-8-1.8-8-4Zm0 0v8c0 2.2 3.6 4 8 4s8-1.8 8-4V8', // db
      input: 'M12 3v12M7 10l5 5 5-5M4 21h16', // ↓
      output: 'M12 21V9M7 14l5-5 5 5M4 3h16', // ↑
      hit: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z', // ◎
      speed: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z', // ⚡
      today: 'M7 3v4M17 3v4M4 9h16M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z', // calendar
      clock: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18ZM12 7v5l3 2', // ttft
      flame: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-2.5-5.5C15 8 13.5 6.5 13 3c-3 2-6 5.5-6 9a7 7 0 0 0 7 10Z', // streak
      bars: 'M5 20v-6M11 20V6M17 20v-9M3 20h18', // peak day
    }
    const cardIcon = (d) => h('svg', {
      width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, h('path', { d }))

    const PALETTE = ['#5275eb', '#10a68e', '#ed9239', '#975be4', '#d55181', '#449aba', '#8b96a7']
    const CopyNotice = React.createContext(() => {})

    function CopyFeedback({ children }) {
      const [message, setMessage] = React.useState(null)
      React.useEffect(() => {
        if (!message) return undefined
        const timer = setTimeout(() => setMessage(null), 1800)
        return () => clearTimeout(timer)
      }, [message])
      return h(CopyNotice.Provider, { value: setMessage }, children,
        message ? h('div', { className: 'ul-toast', role: 'status' }, message.text) : null)
    }

    function NumberValue({ value, label, format = fmtTok }) {
      const notify = React.useContext(CopyNotice)
      if (!Number.isFinite(value)) return t('na')
      const title = `${label} · ${fmtInt(value)} · ${t('copy')}`
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(String(value))
          notify({ text: `${t('copied')} · ${fmtInt(value)}` })
        } catch {
          notify({ text: `${t('copyFailed')} · ${fmtInt(value)}` })
        }
      }
      return h('button', { type: 'button', className: 'ul-value', title, 'aria-label': title, onClick: copy }, format(value))
    }

    function ReadState({ state, empty = false }) {
      if (state.error) return h('div', { className: 'ul-error', role: 'alert' },
        h('span', null, t('loadError'), ' · ', state.error.message),
        h('button', { type: 'button', onClick: state.retry }, t('retry')))
      if (!state.data || empty) return h('div', { className: 'ul-note', role: 'status' }, t(empty && state.data ? 'empty' : 'loading'))
      return null
    }

    function Refresh({ at, onClick, live = false }) {
      return h('div', { className: 'ul-actions' },
        live && at ? h('span', { className: 'ul-liveDot', title: t('svLive') }) : null,
        at ? h('span', null, t('svAsOf'), ' ', fmtClock(at)) : null,
        h('button', { type: 'button', className: 'ul-refresh', onClick },
          cardIcon('M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5'), t('svRefresh')))
    }

    function Metric({ label, icon, value, sub, details }) {
      const [show, setShow] = React.useState(false)
      const reveal = details ? {
        onMouseEnter: () => setShow(true), onMouseLeave: () => setShow(false),
        onFocus: () => setShow(true), onBlur: () => setShow(false),
        onKeyDown: (event) => { if (event.key === 'Escape') setShow(false) },
        tabIndex: typeof value === 'string' ? 0 : undefined,
      } : {}
      return h('div', { className: 'ul-bandItem', ...reveal },
        h('div', { className: 'ul-cardLabel' }, cardIcon(CARD_ICON_D[icon]), label),
        h('div', { className: 'ul-cardValue' }, value),
        sub ? h('div', { className: 'ul-cardSub', title: sub }, sub) : null,
        show && details ? h('div', { className: 'ul-tip', role: 'tooltip' },
          details.map(([name, detail]) => h('div', { key: name, className: 'ul-tipRow' },
            h('span', null, name), h('strong', null, detail)))) : null)
    }

    function SummaryBand({ children }) {
      const ref = React.useRef(null)
      const [columns, setColumns] = React.useState(4)
      React.useLayoutEffect(() => {
        const band = ref.current
        const text = [...band.querySelectorAll('.ul-cardLabel,.ul-cardValue')]
        const fit = () => {
          const width = band.clientWidth
          if (!width) return
          const gap = parseFloat(getComputedStyle(band).columnGap)
          const padding = parseFloat(getComputedStyle(band.firstElementChild).paddingInlineStart)
          const widest = Math.max(...text.map(el => el.getBoundingClientRect().width))
          const cell = Math.max(120, Math.ceil(widest + padding * 2))
          setColumns([8, 4, 2].find(n => n * cell + (n - 1) * gap <= width) ?? 1)
        }
        fit()
        if (typeof ResizeObserver !== 'function') return undefined
        // A locale, value or font change can alter the fit without a window resize.
        const observer = new ResizeObserver(fit)
        observer.observe(band)
        for (const el of text) observer.observe(el)
        return () => observer.disconnect()
      }, [])
      return h('div', { ref, className: 'ul-band ul-summary', 'data-cols': columns,
        style: { '--ul-columns': columns } }, children)
    }

    function SummaryCards({ state }) {
      const s = state.data
      const tokens = (value, label) => h(NumberValue, { value, label })
      return h('section', { 'aria-label': t('sumTitle') },
        h(ReadState, { state }),
        s ? h(SummaryBand, null,
          h(Metric, {
            label: t('totalTokens'), icon: 'tokens', value: tokens(s.tokens, t('totalTokens')),
            details: [[t('totalTokens'), fmtInt(s.tokens)], [t('inputTok'), fmtInt(s.inputTokens)],
              [t('outputTok'), fmtInt(s.outputTokens)], [t('cacheReadTok'), fmtInt(s.cacheReadTokens)],
              [t('cacheWriteTok'), fmtInt(s.cacheWriteTokens)], [t('reasoning'), fmtInt(s.reasoningTokens)]],
          }),
          h(Metric, {
            label: t('todayTokens'), icon: 'today', value: tokens(s.todayTokens ?? 0, t('todayTokens')),
            details: [[t('todayTokens'), fmtInt(s.todayTokens ?? 0)], [t('requests'), fmtInt(s.todayRequests ?? 0)]],
          }),
          h(Metric, {
            label: t('requests'), icon: 'requests',
            value: h(NumberValue, { value: s.requests, label: t('requests'), format: fmtCount }),
            details: [[t('requests'), fmtInt(s.requests)], [t('failures'), fmtInt(s.failures)], [t('errorRate'), fmtPct(s.errorRate)], [t('toolCalls'), fmtInt(s.toolCalls)]],
          }),
          h(Metric, {
            label: t('cacheHit'), icon: 'hit', value: fmtPct(s.cacheHitRate),
            details: [[t('cacheReadTok'), fmtInt(s.cacheReadTokens)], [t('cacheWriteTok'), fmtInt(s.cacheWriteTokens)]],
          }),
          h(Metric, { label: t('peakDay'), icon: 'bars', value: tokens(s.peakDay?.tokens, t('peakDay')),
            details: s.peakDay ? [[s.peakDay.day, fmtInt(s.peakDay.tokens)]] : null }),
          h(Metric, { label: t('streak'), icon: 'flame', value: `${fmtInt(s.streakDays)} ${t('streakUnit')}`,
            details: [[t('activeDays'), fmtInt(s.activeDays)], [t('turns'), fmtInt(s.turns)]] }),
          h(Metric, { label: t('avgTtft'), icon: 'clock', value: fmtMs(s.avgFirstTokenMs),
            details: [[t('avgTtft'), Number.isFinite(s.avgFirstTokenMs) ? `${fmtInt(s.avgFirstTokenMs)} ms` : t('na')]] }),
          h(Metric, { label: t('decodeSpeed'), icon: 'speed', value: fmtSpeed(s.tokensPerSecond) })) : null)
    }

    function TipRow({ name, value, color }) {
      return h('div', { className: 'ul-tipRow' },
        color ? h('span', { className: 'ul-tipDot', style: { background: color } }) : null,
        h('span', { className: 'ul-ellipsis' }, name), h('strong', null, value))
    }

    // Clamp the tooltip to the chart. Its actual width need not be measured.
    function ChartTip({ x, top = 6, children }) {
      const left = `clamp(0px, ${Math.round(x)}px - 110px, 100% - min(100%, 224px))`
      return h('div', { className: 'ul-tip', role: 'tooltip', style: { left, top, width: 'min(224px, 100%)' } }, children)
    }

    // A chart is one tab stop. Arrow keys walk individual buckets, even in dense grids.
    function chartKeys(count, index, setIndex, stride = 1) {
      return {
        tabIndex: 0, role: 'group',
        onFocus: () => setIndex((old) => old ?? count - 1),
        onBlur: () => setIndex(null),
        onKeyDown(event) {
          if (event.key === 'Escape') return setIndex(null)
          const from = index ?? count - 1
          const positions = { Home: 0, End: count - 1, ArrowLeft: from - stride, ArrowRight: from + stride, ArrowUp: from - 1, ArrowDown: from + 1 }
          if (!Object.hasOwn(positions, event.key)) return
          event.preventDefault()
          setIndex(Math.min(count - 1, Math.max(0, positions[event.key])))
        },
      }
    }

    // Fritsch–Carlson tangents keep every segment within the two observed values.
    function fcTangents(xs, ys) {
      const n = xs.length
      const d = []
      for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
      const m = new Array(n).fill(0)
      m[0] = d[0]
      m[n - 1] = d[n - 2]
      for (let i = 1; i < n - 1; i++) {
        m[i] = (d[i - 1] === 0 || d[i] === 0 || Math.sign(d[i - 1]) !== Math.sign(d[i]))
          ? 0
          : (d[i - 1] + d[i]) / 2
      }
      for (let i = 0; i < n - 1; i++) {
        if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue }
        const a = m[i] / d[i]
        const b = m[i + 1] / d[i]
        const s = a * a + b * b
        if (s > 9) {
          const tau = 3 / Math.sqrt(s)
          m[i] = tau * a * d[i]
          m[i + 1] = tau * b * d[i]
        }
      }
      return m
    }

    const rnd = (v) => Math.round(v * 100) / 100

    /** points: [{x,y}] with strictly increasing x → SVG path string (M + C segments). */
    function fcCurvePath(points) {
      const n = points.length
      if (n === 0) return ''
      if (n === 1) return `M${rnd(points[0].x)},${rnd(points[0].y)}`
      const xs = points.map((p) => p.x)
      const ys = points.map((p) => p.y)
      if (n === 2) return `M${rnd(xs[0])},${rnd(ys[0])}L${rnd(xs[1])},${rnd(ys[1])}`
      const m = fcTangents(xs, ys)
      let d = `M${rnd(xs[0])},${rnd(ys[0])}`
      for (let i = 0; i < n - 1; i++) {
        const dx = xs[i + 1] - xs[i]
        d += `C${rnd(xs[i] + dx / 3)},${rnd(ys[i] + (m[i] * dx) / 3)} ${rnd(xs[i + 1] - dx / 3)},${rnd(ys[i + 1] - (m[i + 1] * dx) / 3)} ${rnd(xs[i + 1])},${rnd(ys[i + 1])}`
      }
      return d
    }

    // ── daily multi-model line chart (/daily?group=model) ─────────────────
    const dayKeyOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    const RANGES = [
      { id: 'today', label: 'rToday', days: 1, granularity: 'hour' },
      { id: '7', label: 'r7', days: 7, granularity: 'day' },
      { id: '30', label: 'r30', days: 30, granularity: 'day' },
      { id: '90', label: 'r90', days: 90, granularity: 'day' },
    ]

    // A single series model supplies both the trend and share panels. Aggregate
    // small models together without rounding their values or subtracting arc gaps.
    function modelSeries(data, otherLabel) {
      const totals = data.groupTotals.filter((row) => row.tokens > 0)
      const series = totals.slice(0, 6).map(({ key, tokens }, i) => ({
        key, tokens, color: PALETTE[i], name: data.groupNames?.[key] || key,
        values: data.buckets.map((bucket) => bucket.groups[key] || 0),
      }))
      if (totals.length > 6) {
        const rest = totals.slice(6)
        series.push({
          key: '__ledger_other__', name: otherLabel, color: PALETTE[6],
          tokens: rest.reduce((sum, row) => sum + row.tokens, 0),
          values: data.buckets.map((bucket) => rest.reduce((sum, row) => sum + (bucket.groups[row.key] || 0), 0)),
        })
      }
      return series
    }

    function lineGeometry(width, buckets, series, showRate) {
      const count = buckets.length
      const left = 52
      const right = width - (showRate ? 40 : 8)
      const x = (i) => count === 1 ? (left + right) / 2 : left + (i * (right - left)) / (count - 1)
      let max = 1
      for (const row of series) for (const value of row.values) max = Math.max(max, value)
      const magnitude = 10 ** Math.floor(Math.log10(max))
      const ceiling = Math.ceil(max / magnitude * 2) * magnitude / 2
      const y = (ratio) => 162 - 150 * ratio
      const paths = series.map((row) => {
        const points = row.values.map((value, i) => ({ x: x(i), y: y(value / ceiling) }))
        return { ...row, points, path: fcCurvePath(points) }
      })
      // Separate unknown cache-rate periods instead of inventing measurements.
      let ratePath = ''
      const singleRates = []
      if (showRate) {
        buckets.forEach((bucket, i) => {
          if (!Number.isFinite(bucket.cacheHitRate)) return
          const previous = Number.isFinite(buckets[i - 1]?.cacheHitRate)
          const height = y(bucket.cacheHitRate / 100)
          if (!previous && !Number.isFinite(buckets[i + 1]?.cacheHitRate)) singleRates.push({ x: x(i), y: height })
          ratePath += `${previous ? 'L' : 'M'}${rnd(x(i))},${rnd(height)}`
        })
      }
      const intervals = Math.max(1, Math.min(count - 1, Math.floor((right - left) / 60)))
      const ticks = count === 1 ? [0] : Array.from({ length: intervals + 1 }, (_, i) => Math.round((count - 1) * i / intervals))
      return { left, right, ceiling, paths, ratePath, ticks, x, y, singleRates }
    }

    function LineChart({ data, series, showRate }) {
      const [ref, measured] = useWidth()
      const width = Math.max(230, measured)
      const [index, setIndex] = React.useState(null)
      const buckets = data.buckets
      const { left, right, ceiling, paths, ratePath, ticks, x, y, singleRates } = React.useMemo(
        () => lineGeometry(width, buckets, series, showRate), [width, buckets, series, showRate])
      const item = index === null ? null : buckets[index]
      const label = (key) => data.granularity === 'hour' ? `${key.slice(-2)}:00` : key.slice(5)
      const select = (event) => {
        const bounds = event.currentTarget.getBoundingClientRect()
        const position = (event.clientX - bounds.left) * width / bounds.width
        const nearest = Math.round((position - left) * (buckets.length - 1) / (right - left))
        setIndex(Math.min(buckets.length - 1, Math.max(0, nearest)))
      }
      const total = item?.tokens ?? 0
      return h('div', { className: 'ul-chartWrap', ref },
        h('svg', {
          className: 'ul-chart', viewBox: `0 0 ${width} 190`,
          'aria-label': `${t('dailyTitle')} · ${t('keys')}`, ...chartKeys(buckets.length, index, setIndex),
          onPointerMove: select, onPointerDown: select, onPointerLeave: () => setIndex(null),
        },
        [0, .25, .5, .75, 1].map((g) => h('g', { key: g },
          h('line', { x1: left, x2: right, y1: y(g), y2: y(g), className: 'ul-gridLine' }),
          h('text', { x: left - 7, y: y(g) + 4, textAnchor: 'end' }, fmtAxis(ceiling * g)),
          showRate ? h('text', { x: width, y: y(g) + 4, textAnchor: 'end' }, `${g * 100}%`) : null)),
        paths.map((row) => h('g', { key: row.key },
          h('path', { d: row.path, fill: 'none', stroke: row.color, strokeWidth: 2, strokeLinejoin: 'round' }),
          buckets.length === 1 || item ? h('circle', { cx: x(index ?? 0), cy: row.points[index ?? 0]?.y ?? row.points[0].y, r: 3, fill: row.color }) : null)),
        ratePath ? h('path', { d: ratePath, fill: 'none', className: 'ul-rateLine' }) : null,
        singleRates.map((point) => h('circle', { key: point.x, cx: point.x, cy: point.y, r: 2, fill: 'currentColor' })),
        item ? h('line', { x1: x(index), x2: x(index), y1: 12, y2: 162, stroke: 'currentColor', opacity: .4, strokeDasharray: '4 4' }) : null,
        ticks.map((i) => h('text', { key: i, x: x(i), y: 183, textAnchor: i === buckets.length - 1 && !showRate ? 'end' : 'middle' }, label(buckets[i].key)))),
        item ? h(ChartTip, { x: x(index) },
          h('div', { className: 'ul-tipTitle', 'aria-live': 'polite' }, label(item.key), ' · ', t('statsTotal'), ' ', fmtInt(total)),
          paths.map((row) => h(TipRow, { key: row.key, color: row.color, name: row.name, value: fmtInt(row.values[index]) })),
          showRate ? h(TipRow, { name: t('cacheHit'), value: fmtPct(item.cacheHitRate) }) : null) : null)
    }

    const trackLength = 2 * Math.PI * 51
    function Ring({ rows, caption, value, focus, setFocus }) {
      const sum = rows.reduce((total, row) => total + row.tokens, 0)
      let offset = 0
      return h('div', { className: 'ul-ring', title: `${caption} · ${fmtInt(value)}` },
        h('svg', { viewBox: '0 0 128 128', role: 'img', 'aria-label': `${caption} · ${fmtInt(value)}`,
          onPointerLeave: setFocus ? () => setFocus(null) : undefined },
          h('circle', { cx: 64, cy: 64, r: 51, stroke: 'var(--ul-tint)', fill: 'none', strokeWidth: 16 }),
          h('g', { transform: 'rotate(-90 64 64)' },
            rows.filter((row) => row.tokens > 0).map((row) => {
              const length = row.tokens / sum * trackLength
              const start = offset
              offset += length
              return h('circle', {
                key: row.key, cx: 64, cy: 64, r: 51, fill: 'none', stroke: row.color, strokeWidth: 16,
                strokeDasharray: `${length} ${trackLength}`, transform: `rotate(${start / trackLength * 360} 64 64)`,
                opacity: !focus || focus === row ? 1 : .38,
                onPointerEnter: setFocus ? () => setFocus(row) : undefined,
              })
            }))),
        h('div', { className: 'ul-ringCenter' }, h('b', null, fmtTok(value)), h('small', null, caption)))
    }

    function Donut({ series }) {
      const [focus, setFocus] = React.useState(null)
      const active = series.includes(focus) ? focus : null
      const total = series.reduce((n, row) => n + row.tokens, 0)
      return h('div', { className: 'ul-donutRow' },
        h(Ring, { rows: series, value: active?.tokens ?? total, caption: active ? fmtShare(active.tokens / total) : t('statsTotal'), focus: active, setFocus }),
        h('div', { className: 'ul-donutLegend' },
          series.map((row) => h('div', {
            key: row.key, className: 'ul-donutItem',
            title: `${row.name} · ${fmtInt(row.tokens)} tokens`,
            onPointerEnter: () => setFocus(row), onPointerLeave: () => setFocus(null),
            onFocus: () => setFocus(row), onBlur: () => setFocus(null),
          },
            h('span', { className: 'ul-swatch', style: { background: row.color } }),
            h('span', { className: 'ul-ellipsis' }, row.name),
            h(NumberValue, { value: row.tokens, label: row.name }),
            h('span', { className: 'ul-muted' }, fmtShare(row.tokens / total))))),
        active ? h('div', { className: 'ul-tip', role: 'tooltip', style: { top: 4, left: 0 } },
          h('div', { className: 'ul-ellipsis' }, active.name), fmtInt(active.tokens), ' tokens · ', fmtShare(active.tokens / total)) : null)
    }

    function TrendPlots({ data }) {
      const [hidden, setHidden] = React.useState(new Set())
      const other = t('other')
      const all = React.useMemo(() => modelSeries(data, other), [data, other])
      const series = React.useMemo(() => {
        const visible = all.filter((row) => !hidden.has(row.key))
        return visible.length ? visible : all
      }, [all, hidden])
      const hasRate = data.buckets.some((bucket) => Number.isFinite(bucket.cacheHitRate))
      const toggle = (key) => {
        setHidden((old) => {
          const next = new Set(old)
          if (next.has(key)) next.delete(key)
          else next.add(key)
          return next
        })
      }
      if (!all.length || !data.buckets.length) return h('div', { className: 'ul-chartCard ul-note' }, t('empty'))
      return h('div', { className: 'ul-mixGrid' },
        h('section', { className: 'ul-chartCard' },
          h('h3', { className: 'ul-secTitle' }, data.granularity === 'hour' ? t('hourly') : t('dailyTitle')),
          h(LineChart, { data, series, showRate: hasRate && !hidden.has('rate') }),
          h('div', { className: 'ul-legend' },
            all.map((row) => h('button', {
              key: row.key, type: 'button', className: 'ul-chip', title: row.name,
              'aria-pressed': series.includes(row), onClick: () => toggle(row.key),
              disabled: series.length === 1 && !hidden.has(row.key),
            }, h('span', { className: 'ul-swatch', style: { background: row.color } }),
            h('span', { className: 'ul-ellipsis' }, row.name))),
            hasRate ? h('button', { type: 'button', className: 'ul-chip', 'aria-pressed': !hidden.has('rate'), onClick: () => toggle('rate') },
              h('span', { className: 'ul-dash' }), h('span', { className: 'ul-ellipsis' }, t('cacheHit'))) : null)),
        h('section', { className: 'ul-chartCard' },
          h('h3', { className: 'ul-secTitle' }, t('donutTitle')),
          h(Donut, { series: all })))
    }

    function Trends({ query, range, onRange, state }) {
      const retained = state.pending && state.lastData
      const visible = state.data || retained
      return h('section', { className: 'ul-trends' },
        h('div', { className: 'ul-toolbar' },
          h('h2', { className: 'ul-secTitle' }, t('trends'), h('span', { className: 'ul-muted', role: 'status' }, retained ? t('loading') : spanLabel(query))),
          h('div', { className: 'ul-seg', role: 'group', 'aria-label': t('range') },
            RANGES.map((item) => h('button', {
              key: item.id, type: 'button', 'aria-pressed': item === range,
              className: item === range ? 'ul-segBtn ul-segActive' : 'ul-segBtn',
              onClick: () => onRange(item),
            }, t(item.label))))),
        retained ? null : h(ReadState, { state }),
        visible ? h('div', { 'aria-busy': !!retained }, h(TrendPlots, { key: visible.from + visible.to, data: visible })) : null)
    }

    // Calendar arithmetic uses UTC civil dates, so a local 23/25-hour day
    // never shifts a column. Measurements and SVG nodes stay stable on hover.
    const DAY = 86400000
    const GUTTER = 30
    function heatGeometry(days, width, language) {
      const origin = Date.parse(days[0].day)
      const offset = (new Date(origin).getUTCDay() + 6) % 7
      const monday = origin - offset * DAY
      const cols = Math.ceil((days.length + offset) / 7)
      const capacity = Math.max(12, Math.floor((width - GUTTER) / 10))
      const lines = Math.ceil(cols / capacity)
      const lineCols = Math.ceil(cols / lines)
      const step = Math.min(23, Math.max(7, (width - GUTTER) / lineCols))
      const cell = step - (step > 14 ? 3 : 2)
      const lineHeight = 7 * step + 26
      const format = (options) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' })
      const weekday = format({ weekday: 'short' })
      const month = format({ month: 'short' })
      const date = format({ year: 'numeric', month: 'short', day: 'numeric' })
      const cells = days.map((day, i) => {
        const column = Math.floor((i + offset) / 7)
        const top = 2 + Math.floor(column / lineCols) * lineHeight
        return { ...day, x: GUTTER + (column % lineCols) * step, y: top + ((i + offset) % 7) * step, top }
      })
      const max = Math.max(1, ...days.map((d) => d.tokens))
      const thresholds = [.2, .5, .8].map((ratio) => ratio * ratio * max)
      const level = (value) => value <= 0 ? 0 : 1 + thresholds.filter((stop) => value >= stop).length
      const labels = []
      for (let line = 0; line < lines; line++) {
        const top = 2 + line * lineHeight
        for (let row = 0; row < 7; row++) {
          if (step < 14 && row % 2 === 1) continue
          labels.push({ x: 0, y: top + row * step + cell / 2, text: weekday.format(monday + row * DAY) })
        }
        let lastMonth = -1
        let lastX = -Infinity
        for (let col = 0; col < lineCols && line * lineCols + col < cols; col++) {
          const time = Math.max(origin, monday + (line * lineCols + col) * 7 * DAY)
          const current = new Date(time).getUTCMonth()
          if (current === lastMonth) continue
          lastMonth = current
          const x = GUTTER + col * step
          if (x > width - 28 || x - lastX < 32) continue
          lastX = x
          labels.push({ x, y: top + 7 * step + 10, text: month.format(time) })
        }
      }
      return { cells, labels, date, height: lineHeight * lines - 5, cell, level }
    }

    function Heatmap({ days }) {
      const [ref, width] = useWidth()
      const [index, setIndex] = React.useState(null)
      const language = t('nav') === zh.nav ? 'zh-CN' : 'en-US'
      const geo = React.useMemo(() => width ? heatGeometry(days, width, language) : null, [days, width, language])
      const grid = React.useMemo(() => {
        if (!geo) return null
        return h('g', null,
          geo.labels.map(({ x, y, text }) => h('text', { key: `${x}/${y}`, x, y, dominantBaseline: 'central' }, text)),
          geo.cells.map((c, i) => h('rect', {
            key: c.day, 'data-idx': i, x: c.x, y: c.y, width: geo.cell, height: geo.cell,
            rx: Math.min(3, geo.cell / 4), className: `ul-heat${geo.level(c.tokens)}`,
          })))
      }, [geo])
      if (!geo) return h('div', { className: 'ul-heatWrap', ref })
      const item = index === null ? null : geo.cells[index]
      function point(event) {
        const raw = event.target.dataset.idx
        if (raw !== undefined) setIndex(Number(raw))
      }
      return h('div', { className: 'ul-heatWrap', ref },
        h('svg', {
          className: 'ul-heat', height: geo.height,
          'aria-label': `${t('heatTitle')} · ${t('keys')}`, ...chartKeys(days.length, index, setIndex, 7),
          onPointerMove: point, onPointerDown: point, onPointerLeave: () => setIndex(null),
        }, grid,
        item ? h('rect', { x: item.x, y: item.y, width: geo.cell, height: geo.cell, rx: 2, fill: 'none', stroke: 'currentColor', pointerEvents: 'none' }) : null),
        item ? h(ChartTip, { x: item.x, top: item.top },
          h('div', { className: 'ul-tipTitle', 'aria-live': 'polite' }, geo.date.format(Date.parse(item.day))),
          h(TipRow, { name: 'Tokens', value: fmtInt(item.tokens) }),
          h(TipRow, { name: t('requests'), value: fmtInt(item.requests) })) : null)
    }

    function HeatmapSection({ state }) {
      const days = state.data?.days ?? []
      return h('section', { className: 'ul-chartCard' },
        h('div', { className: 'ul-toolbar' },
          h('h2', { className: 'ul-secTitle' }, t('heatTitle'),
            days.length ? h('span', { className: 'ul-muted' }, spanLabel({ from: days[0].day, to: days.at(-1).day })) : null),
          h('div', { className: 'ul-heatLegend', 'aria-hidden': true },
            t('less'), [0, 1, 2, 3, 4].map((value) => h('span', { key: value, className: `ul-heatKey ul-heat${value}` })), t('more'))),
        h(ReadState, { state, empty: !days.length }),
        days.length ? h(Heatmap, { days }) : null)
    }

    function FoldCard({ title, children }) {
      const [open, setOpen] = React.useState(false)
      return h('section', { className: 'ul-foldCard' },
        h('button', { type: 'button', className: 'ul-foldHead', 'aria-expanded': open, onClick: () => setOpen(!open) },
          title, h('span', { className: 'ul-chevron' }, cardIcon('M9 5l7 7-7 7'))),
        open ? h('div', { className: 'ul-foldBody' }, children) : null)
    }

    function Table({ headers, rows, render, getKey }) {
      return h('div', { className: 'ul-tableScroll' },
        h('table', { className: 'ul-table' },
          h('thead', null, h('tr', null, headers.map((name) => h('th', { key: name, scope: 'col' }, name)))),
          h('tbody', null, rows.map((row) => h('tr', { key: getKey(row) },
            render(row).map((cell, i) => h('td', { key: i }, cell)))))))
    }

    const PAGE_LENGTH = 20
    function Pager({ page, total, change }) {
      if (total <= PAGE_LENGTH) return null
      const max = Math.ceil(total / PAGE_LENGTH)
      return h('div', { className: 'ul-pages' },
        h('button', { type: 'button', disabled: page <= 0, onClick: () => change(page - 1) }, t('prev')),
        h('span', { 'aria-live': 'polite' }, `${page + 1} / ${max} · ${fmtInt(total)}`),
        h('button', { type: 'button', disabled: page >= max - 1, onClick: () => change(page + 1) }, t('next')))
    }

    function LocalTable({ rows, ...props }) {
      const [page, setPage] = React.useState(0)
      const current = Math.max(0, Math.min(page, Math.ceil(rows.length / PAGE_LENGTH) - 1))
      return h(React.Fragment, null,
        h(Table, { ...props, key: current, rows: rows.slice(current * PAGE_LENGTH, (current + 1) * PAGE_LENGTH) }),
        h(Pager, { page: current, total: rows.length, change: setPage }))
    }

    const displayName = (name, detail = name) => h('span', { className: 'ul-ellipsis', title: detail }, name)
    const tokenCell = (value) => h(NumberValue, { value, label: 'Tokens' })
    const kindLabel = (kind) => t(({ main: 'kindMain', subagent: 'kindSub', workflow: 'kindWorkflow' })[kind] || 'kindMain')
    function ToolsTable({ query, tick }) {
      const state = useRead('tools', query, tick)
      const rows = state.data?.tools ?? []
      return h(React.Fragment, null,
        h(ReadState, { state, empty: !rows.length }),
        rows.length ? h(LocalTable, {
          headers: [t('tName'), t('tCalls'), t('tFail'), t('tAvg')], rows, getKey: (row) => row.name,
          render: (row) => [
            displayName(row.name),
            h('span', null, h('span', { className: 'ul-bar' }, h('i', { style: { width: `${Math.min(100, row.percent)}%` } })), fmtInt(row.calls)),
            fmtPct(row.calls ? row.failures / row.calls * 100 : null), fmtMs(row.avgDurationMs),
          ],
        }) : null)
    }

    function SessionsTable({ tick }) {
      const [text, setText] = React.useState('')
      const [query, setQuery] = React.useState({ q: '', page: 0, sort: 'tokens' })
      React.useEffect(() => {
        if (text.trim() === query.q) return undefined
        const timer = setTimeout(() => setQuery((q) => ({ ...q, q: text.trim(), page: 0 })), 250)
        return () => clearTimeout(timer)
      }, [text, query.q])
      const state = useRead('sessions', {
        limit: PAGE_LENGTH, offset: query.page * PAGE_LENGTH, q: query.q,
        sort: query.sort,
      }, tick)
      const rows = state.data?.rows ?? []
      const toggle = () => setQuery({ ...query, page: 0, sort: query.sort === 'tokens' ? 'recent' : 'tokens' })
      return h(React.Fragment, null,
        h('div', { className: 'ul-row' },
          h('input', { type: 'search', className: 'ul-query', 'aria-label': t('search'), placeholder: t('search'),
            value: text, onChange: (event) => setText(event.target.value) }),
          h('button', { type: 'button', className: 'ul-sort', onClick: toggle }, t(query.sort), ' ↓')),
        h(ReadState, { state, empty: !rows.length }),
        rows.length ? h(Table, {
          headers: [t('sName'), t('sKind'), t('sDays'), t('sReq'), t('sTok')], rows, getKey: (row) => row.id,
          render: (row) => [
            displayName(row.name || row.id, [row.name, row.id].filter(Boolean).join(' · ')), kindLabel(row.kind),
            displayName(spanLabel({ from: row.firstDay, to: row.lastDay })), fmtInt(row.requests), tokenCell(row.tokens),
          ],
        }) : null,
        h(Pager, { page: query.page, total: state.data?.total ?? 0, change: (page) => setQuery({ ...query, page }) }))
    }

    // Context size is estimated when the provider has no latest prompt.
    // Composition percentages use the sum of the estimates, never the billed denominator.
    const BUCKETS = [
      ['systemPrompt', 'bucketSystemPrompt', '#7a70e9'], ['user', 'bucketUser', '#17ac84'],
      ['skill', 'bucketSkill', '#49adcf'], ['toolResult', 'bucketToolResult', '#4d76ed'],
      ['toolDef', 'bucketToolDef', '#e9a12e'], ['injected', 'bucketInjected', '#aa62de'],
      ['assistant', 'bucketAssistant', '#e57243'], ['output', 'bucketOutput', '#d35490'],
    ]
    function Breakdown({ context, composition }) {
      const volume = context || composition
      const isContext = !!context
      const rows = BUCKETS.slice(0, isContext ? 7 : 8).map(([key, label, color]) => ({
        key, color, label: t(label), tokens: volume.buckets?.find((row) => row.key === key)?.tokens ?? 0,
      }))
      const total = rows.reduce((sum, row) => sum + row.tokens, 0)
      const estimate = isContext && !Number.isFinite(context.promptTokens)
      const used = isContext ? (estimate ? context.totalTokens : context.promptTokens) : composition.billedTokens
      const capacity = context?.contextWindow
      const filled = capacity > 0 ? used / capacity * 100 : null
      const share = (row) => total ? row.tokens / total : 0
      const model = isContext ? [context.provider, context.model].filter(Boolean).join(' · ') : ''
      const hit = !isContext ? hitOf(composition.totals) : null
      const legend = h('div', { className: 'ul-usageList' },
        rows.map((row) => h('div', { key: row.key, className: 'ul-usageItem' },
          h('span', { className: 'ul-tipDot', style: { background: row.color } }),
          h('span', { className: 'ul-ellipsis' }, row.label),
          h('span', { className: 'ul-muted' }, fmtShare(share(row))),
          h('span', { title: `${row.key === 'output' ? t('statsIncludesThinking') : t('estimate')} · ${fmtInt(row.tokens)}` },
            row.key === 'output' ? '' : '≈', fmtTok(row.tokens)))))
      return h('section', { className: 'ul-chartCard' },
        h('div', { className: 'ul-toolbar' },
          h('h3', { className: 'ul-secTitle' }, t(isContext ? 'currentContextTitle' : 'statsTitle')),
          isContext ? displayName(model) : hit !== null ? h('span', { className: 'ul-muted' }, t('statsCacheHit'), ' ', fmtPct(hit)) : null),
        isContext ? h(React.Fragment, null,
          h('div', { className: 'ul-usageRow' },
            h('strong', { title: `${t(estimate ? 'estimate' : 'promptBilled')} · ${fmtInt(used)}` },
              estimate ? '≈' : '', h(NumberValue, { value: used, label: t(estimate ? 'estimate' : 'promptBilled') }),
              capacity > 0 ? h('span', { className: 'ul-muted', title: fmtInt(capacity) }, ` / ${fmtTok(capacity)} tokens`) : ' tokens'),
            filled !== null ? h('span', { className: 'ul-muted' }, `${fmtPct(filled)} ${t('contextUsedShort')}`) : null),
          h('div', { className: 'ul-stack', role: 'img', 'aria-label': filled === null ? t('estimate') : fmtPct(filled) },
            rows.map((row) => h('span', {
              key: row.key, style: { width: `${share(row) * Math.min(100, filled ?? 100)}%`, background: row.color },
            }))),
          legend,
          h('div', { className: 'ul-muted' }, t(estimate ? 'estimateHint' : 'promptHint'))) :
          h(React.Fragment, null,
            h('div', { className: 'ul-usageBody' },
              h(Ring, { rows, value: used, caption: t('statsTotal') }), legend),
            h('div', { className: 'ul-muted' }, t('billedHint'))))
    }

    const hitOf = (row) => {
      const denom = (row.inputTokens || 0) + (row.cacheReadTokens || 0) + (row.cacheWriteTokens || 0)
      return denom > 0 ? ((row.cacheReadTokens || 0) / denom) * 100 : null
    }

    const SessionDetails = React.memo(function SessionDetails({ data }) {
      const { totals, requests, failures, degraded, context, composition } = data
      const children = data.children ?? []
      const models = data.byModel ?? []
      const rate = requests > 0 ? fmtPct(failures / requests * 100) : t('na')
      const tokenMetric = (label, icon, value, sub) => h(Metric, {
        label, icon, value: h(NumberValue, { value, label }), sub: sub ?? fmtInt(value),
      })
      return h(React.Fragment, null,
        h('div', { className: 'ul-band' },
          tokenMetric('Tokens', 'tokens', totals.tokens),
          h(Metric, { label: t('requests'), icon: 'requests',
            value: h(NumberValue, { value: requests, label: t('requests'), format: fmtCount }),
            sub: `${t('failures')} ${fmtInt(failures)} · ${rate}` }),
          tokenMetric(t('inputTok'), 'input', totals.inputTokens),
          tokenMetric(t('outputTok'), 'output', totals.outputTokens, `${t('reasoning')} ${fmtTok(totals.reasoningTokens)}`),
          h(Metric, { label: t('cacheHit'), icon: 'hit', value: fmtPct(hitOf(totals)), sub: `${t('cacheReadTok')} ${fmtTok(totals.cacheReadTokens)}` }),
          h(Metric, { label: t('decodeSpeed'), icon: 'speed', value: fmtSpeed(data.tokensPerSecond), sub: `${t('avgTtft')} ${fmtMs(data.avgFirstTokenMs)}` })),
        degraded ? h('div', { className: 'ul-banner', role: 'status' }, t(data.kvOk === false ? 'kvError' : 'svDegraded')) : null,
        data.partial ? h('div', { className: 'ul-banner', role: 'status' }, t('partial')) : null,
        context || composition ? h('div', { className: context && composition ? 'ul-grid' : undefined },
          context ? h(Breakdown, { context }) : null, composition ? h(Breakdown, { composition }) : null) : null,
        h('div', { className: 'ul-grid' },
          h('section', { className: 'ul-chartCard' },
            h('h3', { className: 'ul-secTitle' }, t('svChildren'), h('span', { className: 'ul-muted' }, fmtInt(children.length))),
            children.length ? h(LocalTable, {
              rows: children, getKey: (row) => row.id,
              headers: [t('sName'), t('sReq'), 'Tokens', t('svHit'), t('avgTtft'), t('svTokSpeed'), t('sKind')],
              render: (row) => [
                displayName(row.name || row.id), fmtInt(row.requests), tokenCell(row.tokens), fmtPct(hitOf(row)),
                fmtMs(row.avgFirstTokenMs), fmtSpeed(row.tokensPerSecond), kindLabel(row.kind),
              ],
            }) : h('div', { className: 'ul-note' }, t('svNoChildren'))),
          h('section', { className: 'ul-chartCard' },
            h('h3', { className: 'ul-secTitle' }, t('svModels'), h('span', { className: 'ul-muted' }, t('detailScope'))),
            models.length ? h(LocalTable, {
              rows: models, getKey: (row) => `${row.provider}/${row.model}`,
              headers: [t('svModel'), t('sReq'), t('inputTok'), t('outputTok'), t('cacheReadTok'), t('cacheWriteTok'), t('svHit')],
              render: (row) => [
                displayName(row.name || row.model || t('svUnknownModel'), [row.name, row.provider, row.model].filter(Boolean).join(' · ')),
                fmtInt(row.requests), tokenCell(row.inputTokens), tokenCell(row.outputTokens),
                tokenCell(row.cacheReadTokens), tokenCell(row.cacheWriteTokens), fmtPct(hitOf(row)),
              ],
            }) : h('div', { className: 'ul-note' }, t('svNoModels')))))
    })

    function SessionPanel({ sessionId }) {
      const state = useRead('session', { id: sessionId, compact: true })
      return h('div', { className: 'ul-svPage' },
        h('div', { className: 'ul-head' },
          h('div', null, h('h2', { className: 'ul-heading' }, t('svTotals')), h('p', { className: 'ul-scope' }, t('svScope'))),
          h(Refresh, { at: state.at, onClick: state.retry, live: !state.error })),
        h(ReadState, { state }),
        state.data ? h(SessionDetails, { data: state.data, language: t('nav') }) : null)
    }

    function SessionUsageView({ sessionId }) {
      return h(Pane, { className: 'ul-session' },
        h(CopyFeedback, null, sessionId ? h(SessionPanel, { key: sessionId, sessionId }) : h('div', { className: 'ul-note' }, t('empty'))))
    }

    function StatusBanner({ state }) {
      const status = state.data
      const parts = []
      if (status?.sqliteOk === false || (status?.degraded && status?.kvOk !== false)) parts.push(t('degraded'))
      if (status?.kvOk === false) parts.push(t('kvError'))
      if (status?.backfill?.running) parts.push(`${t('backfill')} ${status.backfill.done}/${status.backfill.total}…`)
      if (status?.backfill?.error) parts.push(t('scanError'))
      if (status?.recordFailures > 0) parts.push(`${fmtInt(status.recordFailures)} ${t('recordFail')}`)
      if (state.error) return h(ReadState, { state })
      return parts.length ? h('div', { className: 'ul-banner', role: 'status' }, parts.join(' · ')) : null
    }

    function Overview({ goBack }) {
      const [tick, refresh] = React.useReducer((n) => n + 1, 0)
      const [range, setRange] = React.useState(RANGES[0])
      const status = useRead('status', {}, tick)
      const summary = useRead('summary', {}, tick)
      const running = !!status.data?.backfill?.running
      const wasRunning = React.useRef(false)
      React.useEffect(() => {
        if (wasRunning.current && !running) refresh()
        wasRunning.current = running
      }, [running])
      const end = new Date()
      const start = new Date(end)
      start.setDate(end.getDate() - range.days + 1)
      const query = { from: dayKeyOf(start), to: dayKeyOf(end) }
      const daily = useRead('daily', { ...query, group: 'model', granularity: range.granularity }, tick)
      const heat = useRead('heatmap', {}, tick)
      const unavailable = [status, summary, daily, heat].every((state) => state.error && !state.data)
      return h('div', { className: 'ul-panel' },
        h('div', { className: 'ul-head' },
          h('div', { className: 'ul-row' },
            goBack ? h('button', { type: 'button', className: 'ul-back', onClick: goBack, 'aria-label': t('back'), title: t('back') },
              cardIcon('M20 12H4m7-7-7 7 7 7')) : null,
            h('h1', { className: 'ul-heading' }, t('nav'))),
          h(Refresh, { at: summary.at, onClick: refresh })),
        unavailable ? h('div', { className: 'ul-error ul-loadFailed', role: 'alert' }, t('loadError'), ' · ', summary.error.message)
          : h(React.Fragment, null,
            h(StatusBanner, { state: status }),
            h(SummaryCards, { state: summary }),
            h(Trends, { query, range, onRange: setRange, state: daily }),
            h(HeatmapSection, { state: heat }),
            h('div', { className: 'ul-grid' },
              h(FoldCard, { title: `${t('toolsTitle')} · ${t(range.label)}` }, h(ToolsTable, { query, tick })),
              h(FoldCard, { title: `${t('sessTitle')} · ${t('allTime')}` }, h(SessionsTable, { tick })))))
    }

    function PanelPage({ goBack }) {
      return h(Pane, { className: 'ul-page' }, h(CopyFeedback, null, h(Overview, { goBack })))
    }
    function Section() { return h(PanelPage, {}) }

    function SidebarIcon({ size }) {
      const s = typeof size === 'number' ? size : 16
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M3 3v18h18 M18 17V9 M13 17V5 M8 17v-3' }))
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        ctx.effect(() => {
          const offs = [
            ctx.locale.register(LOCALE_NS, 'zh', zh),
            ctx.locale.register(LOCALE_NS, 'en', en),
            ctx.locale.register(LOCALE_NS, 'zh-TW', zh),
          ]
          return () => { for (const off of offs) off() }
        }, 'dsh-usage-ledger: dictionaries')
        t = ctx.locale.bind(LOCALE_NS)
        // The host exposes only the active panel, so remember one previous selection.
        let previousPanelId = null
        let lastPanelId = ctx.layout.panelInfo.getSnapshot().activePanelId
        ctx.effect(() => ctx.layout.panelInfo.subscribe(() => {
          const next = ctx.layout.panelInfo.getSnapshot().activePanelId
          if (next === 'usage-ledger' && lastPanelId !== 'usage-ledger') previousPanelId = lastPanelId
          lastPanelId = next
        }), 'dsh-usage-ledger: panel history')
        const goBack = () => {
          if (previousPanelId === null || previousPanelId === 'usage-ledger') { ctx.layout.selectPanel(null); return }
          try { ctx.layout.selectPanel(previousPanelId) } catch { ctx.layout.selectPanel(null) }
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'usage-ledger', order: 31, label: () => t('nav'), locale: LOCALE_NS,
        }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: 'usage-ledger', locale: LOCALE_NS, inject: () => ({ goBack }),
        }, PanelPage))
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config', key: 'dsh-usage-ledger', locale: LOCALE_NS,
        }, Section))
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view', id: 'usage-ledger-usage', order: 21, label: () => t('tab'), locale: LOCALE_NS,
        }, SessionUsageView))
      },
    }
  },
})
