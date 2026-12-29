/**
 * Build the browser client-half as a platform module-table factory.
 * No bundler / devDependencies: the source is a single ES module with no imports,
 * so it can be inlined into window.__ModuleLoader__.load({id, factory}) verbatim.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const src = readFileSync('src/client-entry.js', 'utf8').replace(/\r\n/g, '\n')
const body = src.replace(/^export /gm, '').trimEnd()
const factory = `window.__ModuleLoader__.load({id:'kaleidosec-dsh',factory:require=>{var module={exports:{}};var exports=module.exports;Object.defineProperty(exports,Symbol.toStringTag,{value:'Module'});\n` +
  body +
  `\nObject.assign(exports,{apply,inject,name});return module.exports}});\n`

// B-1 (native look): a small, scoped stylesheet inlined as a string. No bundler,
// no external file, no @import. All selectors are under .ks- so a non-preset
// session renders nothing styled. Colors come from the 450 --dsw-* tokens that
// dsh-client-ui-theme injects at runtime (verified on 0.2.2-rc.5, 2026-12-17);
// each carries a static fallback so a missing token can never blank the view.
// Kept as a JS string literal via JSON.stringify so the surrounding template
// cannot eat backticks or ${...}.
const KALEIDOSEC_CSS = `
.ks-view{font-family:var(--dsw-font-family,inherit);color:var(--dsw-alias-label-primary,#1f2328);display:flex;flex-direction:column;gap:10px;padding:2px 0;box-sizing:border-box;min-width:0}
.ks-tabs{display:flex;align-items:center;gap:2px;border-bottom:0.5px solid var(--dsw-alias-border-l2,#e5e7eb)}
.ks-tab{appearance:none;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);padding:8px 12px;font:inherit;font-size:13px;cursor:pointer;line-height:1.4;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.ks-tab:hover{color:var(--dsw-alias-label-primary,#1f2328);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.ks-tab-active{color:var(--dsw-alias-label-primary,#1f2328);border-bottom-color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.ks-filter-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-height:32px}
.ks-filter-row select{font:inherit;font-size:12px;padding:4px 8px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-settings-card-fill,#ffffff);color:inherit;line-height:1.4}
.ks-note{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);line-height:1.4}
.ks-list{display:flex;flex-direction:column;gap:8px;min-width:0}
.ks-card{display:flex;flex-direction:column;min-width:0;padding:0;border:0.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2,#e5e7eb));border-radius:var(--dsw-radius-xl,12px);background:var(--dsw-alias-settings-card-fill,#ffffff);box-sizing:border-box;overflow:hidden}
.ks-card-head{display:flex;align-items:center;gap:8px;min-width:0;min-height:40px;padding:6px 8px 6px 12px;box-sizing:border-box}
.ks-card-check{flex:none;margin:0;cursor:pointer}
.ks-card-main{flex:1 1 auto;min-width:0;text-align:left;appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:13px;font-weight:600;line-height:1.5;padding:4px 2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.ks-card-main:hover{color:var(--dsw-alias-label-secondary,#57606a)}
.ks-badge{display:inline-flex;align-items:center;font-size:11px;line-height:18px;height:20px;padding:0 8px;border-radius:var(--dsw-radius-md,8px);white-space:nowrap;color:var(--dsw-alias-label-secondary,#57606a);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04))}
.ks-detail{margin:0;padding:10px 12px;border-top:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));font-size:11px;line-height:1.5;font-family:ui-monospace,monospace;overflow:auto;max-height:320px;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-empty{padding:28px 16px;text-align:center;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px;border:0.5px dashed var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-xl,12px)}
.ks-pager{display:flex;align-items:center;justify-content:center;gap:10px;padding-top:4px}
.ks-pager button{font:inherit;font-size:12px;line-height:1.4;padding:5px 12px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-settings-card-fill,#ffffff);color:inherit;cursor:pointer}
.ks-pager button:disabled{opacity:.45;cursor:default}
/* B-2: inline octicon glyphs (fill=currentColor, no external asset) */
.ks-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#8b949e)}
.ks-tab .ks-icon{color:inherit}
.ks-card-icon{color:var(--dsw-alias-label-tertiary,#8b949e)}
/* B-2: per-tab usage guide + two-tier empty state */
.ks-guide{display:flex;align-items:center;gap:6px;padding:6px 10px;border:0.5px solid var(--dsw-alias-border-l1,#e5e7eb);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.03));font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-empty-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-empty-hint{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);margin-top:3px}
/* B-2: reasoning path as a connected vertical timeline (not detached pills) */
.ks-timeline{display:flex;flex-direction:column;min-width:0;padding-left:2px}
.ks-timeline-item{position:relative;display:flex;gap:10px;padding:0}
.ks-timeline-rail{position:relative;flex:none;width:22px;display:flex;flex-direction:column;align-items:center}
.ks-timeline-rail:after{content:'';flex:1;width:1px;min-height:12px;background:var(--dsw-alias-border-l2,#e5e7eb)}
.ks-timeline-item:last-child .ks-timeline-rail:after{display:none}
.ks-timeline-node{flex:none;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:600;color:#fff;background:var(--dsw-alias-label-tertiary,#8b949e);box-sizing:border-box}
.ks-timeline-node[data-tone='success']{background:var(--dsw-alias-state-success-primary,#1a7f37)}
.ks-timeline-node[data-tone='error']{background:var(--dsw-alias-state-error-primary,#cf222e)}
.ks-timeline-node[data-tone='warn']{background:var(--dsw-alias-state-warn-primary,#9a6700)}
.ks-timeline-node[data-tone='active']{background:#0969da}
.ks-timeline-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;padding-bottom:12px}
.ks-timeline-title{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:8px;text-align:left;appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12.5px;font-weight:600;line-height:1.5;padding:0;cursor:pointer}
.ks-timeline-heading{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ks-chevron{flex:none;width:12px;text-align:center;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b949e)}
/* B-2/B-3: severity pre-screen color (state-provided, never a final grade).
   Four-tier palette: low=green, medium=yellow, high=light red, critical=dark red;
   the label is centered inside the colored box. */
.ks-sev{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:36px;height:20px;padding:0 8px;border-radius:var(--dsw-radius-sm,4px);font-size:11px;font-weight:600;line-height:20px;text-align:center;white-space:nowrap;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));color:var(--dsw-alias-label-secondary,#57606a)}
.ks-sev[data-tone='critical']{color:#ffffff;background:#8e1b1b}
.ks-sev[data-tone='high']{color:#ffffff;background:#d9483f}
.ks-sev[data-tone='medium']{color:#3a2b00;background:#e0a800}
.ks-sev[data-tone='low']{color:#ffffff;background:#1a7f37}
/* B-2: evidence-strength dots — intensity, NOT a severity ladder */
.ks-strength{flex:none;display:inline-flex;align-items:center;gap:3px}
.ks-strength-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-border-l2,#d0d7de)}
.ks-strength[data-level='1'] .ks-strength-dot:nth-child(-n+1),
.ks-strength[data-level='2'] .ks-strength-dot:nth-child(-n+2),
.ks-strength[data-level='3'] .ks-strength-dot:nth-child(-n+3),
.ks-strength[data-level='4'] .ks-strength-dot:nth-child(-n+4){background:#0969da}
/* P0: UI-only pre-screen marks. "待确认" is the conservative default; human
   marks/batch marks live in React state and are never written anywhere. */
.ks-batch{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-batch-count{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-batch-btn{font:inherit;font-size:11px;line-height:1.4;padding:3px 8px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-settings-card-fill,#ffffff);color:inherit;cursor:pointer}
.ks-batch-btn:disabled{opacity:.45;cursor:default}
.ks-level{font:inherit;font-size:11px;line-height:1.4;padding:2px 6px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-settings-card-fill,#ffffff);color:inherit}
/* B-3: search inputs, asset type tag, compact path/detail rows */
.ks-search{font:inherit;font-size:12px;line-height:1.4;padding:4px 8px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-settings-card-fill,#ffffff);color:inherit;min-width:190px}
.ks-type-badge{flex:none;display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:var(--dsw-radius-md,8px);font-size:11px;line-height:20px;white-space:nowrap;color:var(--dsw-alias-label-secondary,#57606a);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04))}
/* ===== B-4 user-facing UX ===== */
.ks-view{--ks-low-fg:#276749;--ks-low-bg:#e6f2ea;--ks-low-bd:#c5decf;--ks-med-fg:#7a5a12;--ks-med-bg:#fbf3dc;--ks-med-bd:#e8d49a;--ks-high-fg:#a13c34;--ks-high-bg:#f9e7e4;--ks-high-bd:#e7c1bc;--ks-crit-fg:#521616;--ks-crit-bg:#e7bcbc;--ks-crit-bd:#c48a8a;--ks-act-fg:#3c678f;--ks-act-bg:#e7eff7;--ks-act-bd:#b9cfe4;--ks-deep-fg:#635389;--ks-deep-bg:#efecf7;--ks-deep-bd:#cdc4e3;--ks-park-fg:#7d611d;--ks-park-bg:#f8f0de;--ks-park-bd:#e3d2a6;--ks-closed-fg:#3f6a4f;--ks-closed-bg:#e8f1ea;--ks-closed-bd:#c1d8c8;--ks-unk-fg:#5f6b73;--ks-unk-bg:#eef0f2;--ks-unk-bd:#d4d9de;--ks-accent:#5b7ea8;--ks-dot-empty:#d9dee4;width:calc(100% - 40px);max-width:none;margin:20px;padding:0;gap:0;background:var(--ks-panel-bg,#f4f6f8);border:1px solid var(--ks-panel-bd,#dfe4ea);border-radius:16px;overflow:hidden;box-sizing:border-box;min-width:0}
.ks-tabs{gap:4px}
.ks-tab{font-size:13.5px;padding:9px 12px}
.ks-guide{align-items:flex-start;gap:8px;padding:8px 12px;border-radius:10px;font-size:12.5px;line-height:1.55}
.ks-note{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-filter-row{gap:10px;min-height:32px}
.ks-filter-row select,.ks-search{font-size:12.5px;line-height:1.4;padding:5px 10px;height:30px;box-sizing:border-box}
.ks-search{flex:1 1 220px;max-width:320px;min-width:160px}
.ks-sev{min-width:52px;height:24px;padding:0 8px;border-radius:6px;border:1px solid transparent;font-size:12px;line-height:1;text-align:center;justify-content:center;font-weight:600}
.ks-sev[data-tone='critical']{color:var(--ks-crit-fg,#521616);background:var(--ks-crit-bg,#e7bcbc);border-color:var(--ks-crit-bd,#c48a8a)}
.ks-sev[data-tone='high']{color:var(--ks-high-fg,#a13c34);background:var(--ks-high-bg,#f9e7e4);border-color:var(--ks-high-bd,#e7c1bc)}
.ks-sev[data-tone='medium']{color:var(--ks-med-fg,#7a5a12);background:var(--ks-med-bg,#fbf3dc);border-color:var(--ks-med-bd,#e8d49a)}
.ks-sev[data-tone='low']{color:var(--ks-low-fg,#276749);background:var(--ks-low-bg,#e6f2ea);border-color:var(--ks-low-bd,#c5decf)}
.ks-timeline-node{width:24px;height:24px;font-size:11px;font-weight:700;border:1px solid var(--ks-unk-bd,#d4d9de);color:var(--ks-unk-fg,#5f6b73);background:var(--ks-unk-bg,#eef0f2)}
.ks-timeline-node[data-tone='success']{color:var(--ks-closed-fg,#3f6a4f);background:var(--ks-closed-bg,#e8f1ea);border-color:var(--ks-closed-bd,#c1d8c8)}
.ks-timeline-node[data-tone='error']{color:var(--ks-crit-fg,#521616);background:var(--ks-crit-bg,#e7bcbc);border-color:var(--ks-crit-bd,#c48a8a)}
.ks-timeline-node[data-tone='warn']{color:var(--ks-park-fg,#7d611d);background:var(--ks-park-bg,#f8f0de);border-color:var(--ks-park-bd,#e3d2a6)}
.ks-timeline-node[data-tone='active']{color:var(--ks-act-fg,#3c678f);background:var(--ks-act-bg,#e7eff7);border-color:var(--ks-act-bd,#b9cfe4)}
.ks-timeline-node[data-tone='deep']{color:var(--ks-deep-fg,#635389);background:var(--ks-deep-bg,#efecf7);border-color:var(--ks-deep-bd,#cdc4e3)}
.ks-timeline-title{width:100%;font-size:14px;font-weight:600;line-height:1.5;padding:4px 0}
.ks-badge{font-size:12px;height:22px;line-height:22px;padding:0 8px;border-radius:6px}
.ks-card-main{font-size:14px;line-height:1.5;padding:5px 2px}
.ks-card{padding:2px;border-radius:12px}
.ks-col-head{display:grid;align-items:center;gap:10px;padding:0 10px 2px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.ks-col-head-findings{grid-template-columns:20px 18px minmax(0,1fr) 142px 96px}
.ks-col-head-assets{grid-template-columns:18px minmax(0,1fr) 76px}
.ks-card-findings .ks-card-head{display:grid;grid-template-columns:20px 18px minmax(0,1fr) 142px 96px;align-items:center;gap:10px;min-height:48px;padding:6px 10px}
.ks-card-assets .ks-card-head{display:grid;grid-template-columns:18px minmax(0,1fr) 76px;align-items:center;gap:10px;min-height:46px;padding:6px 10px}
.ks-card-check{width:15px;height:15px;margin:0;cursor:pointer}
.ks-strength-cell{display:inline-flex;align-items:center;gap:6px;min-width:0;flex-wrap:nowrap;overflow:hidden}
.ks-strength{flex:none;display:inline-flex;align-items:center;gap:3px}
.ks-strength-dot{width:6px;height:6px;border-radius:50%;background:var(--ks-dot-empty,#d9dee4)}
.ks-strength[data-level='1'] .ks-strength-dot:nth-child(-n+1),.ks-strength[data-level='2'] .ks-strength-dot:nth-child(-n+2),.ks-strength[data-level='3'] .ks-strength-dot:nth-child(-n+3),.ks-strength[data-level='4'] .ks-strength-dot:nth-child(-n+4){background:var(--ks-accent,#5b7ea8)}
.ks-strength-label{font-size:12px;color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-muted{color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px}
.ks-level{width:100%;height:28px;font-size:12px;padding:2px 6px;box-sizing:border-box}
.ks-type-badge{font-size:12px;height:22px;line-height:22px;padding:0 8px;justify-self:end}
.ks-batch{gap:8px;padding:8px 10px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));font-size:12.5px}
.ks-batch-count{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}
.ks-batch-label{font-size:12.5px;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-batch-select{font:inherit;font-size:12.5px;height:28px;padding:2px 8px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;background:var(--dsw-alias-settings-card-fill,#ffffff);color:inherit}
.ks-batch-btn{font-size:12.5px;height:28px;padding:0 10px;border-radius:8px}
.ks-detail{margin-top:8px;padding:12px 14px;border-radius:10px;font-family:inherit;font-size:12.5px;line-height:1.65;max-height:480px}
.ks-detail.ks-detail-solo{padding:12px}
.ks-detail-solo>.ks-basic{margin:0}
.ks-detail-note{margin-top:8px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b949e)}
.ks-basic{margin:2px 0 10px;padding:12px 14px;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fafbfc);display:grid;grid-template-columns:76px minmax(0,1fr);gap:8px 12px;align-items:start;font-size:12.5px;line-height:1.6}
.ks-basic-k{color:var(--dsw-alias-label-tertiary,#8b949e);white-space:nowrap}
.ks-basic-v{min-width:0;color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}
.ks-detail-body{display:flex;flex-direction:column;gap:4px}
.ks-md-block{display:flex;flex-direction:column;gap:4px;min-width:0}
.ks-md-h{margin:10px 0 2px;font-size:13.5px;font-weight:700;line-height:1.5;color:var(--dsw-alias-label-primary,#1f2328)}
.ks-md-h3{margin:6px 0 1px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-md-p{margin:0;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}
.ks-md-ul{margin:2px 0 4px;padding-left:18px;display:flex;flex-direction:column;gap:2px;font-size:12.5px;line-height:1.65;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-code{margin:4px 0 6px;padding:8px 10px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));border-radius:6px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;overflow-x:auto;color:var(--dsw-alias-label-primary,#1f2328)}
.ks-inline-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));padding:0 4px;border-radius:4px}
.ks-legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-left:auto;font-size:12px;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-legend-item{display:inline-flex;align-items:center;gap:5px}
.ks-legend-dot{width:9px;height:9px;border-radius:50%;background:var(--ks-unk-bg,#eef0f2);border:1px solid var(--ks-unk-bd,#d4d9de);display:inline-block}
.ks-legend-dot[data-tone='active']{background:var(--ks-act-bg,#e7eff7);border-color:var(--ks-act-bd,#b9cfe4)}
.ks-legend-dot[data-tone='deep']{background:var(--ks-deep-bg,#efecf7);border-color:var(--ks-deep-bd,#cdc4e3)}
.ks-legend-dot[data-tone='warn']{background:var(--ks-park-bg,#f8f0de);border-color:var(--ks-park-bd,#e3d2a6)}
.ks-legend-dot[data-tone='success']{background:var(--ks-closed-bg,#e8f1ea);border-color:var(--ks-closed-bd,#c1d8c8)}
.ks-empty-title{font-size:13px}
.ks-empty-hint{font-size:12px}
/* ===== B-5 rounded panel surface, tonal layers, centered column headers ===== */
.ks-view{--ks-panel-bg:#f4f6f8;--ks-panel-head:#e9edf1;--ks-panel-bd:#dfe4ea;--ks-panel-line:#e1e5ea;--ks-panel-card:#ffffff}
.ks-view>.ks-tabs{padding:4px 16px 0;background:var(--ks-panel-head,#e9edf1);border-bottom:1px solid var(--ks-panel-line,#e1e5ea)}
.ks-view>.ks-guide{margin:14px 16px 0;padding:0;align-items:center;background:transparent;border:0;border-radius:0}
.ks-view>.ks-filter-row{padding:12px 16px;border-bottom:1px solid var(--ks-panel-line,#e1e5ea)}
.ks-view>.ks-batch{margin:12px 16px 0;background:var(--ks-panel-card,#ffffff)}
.ks-view>.ks-col-head{margin:12px 16px 0;padding:7px 12px;min-height:34px;box-sizing:border-box;background:var(--ks-panel-card,#ffffff);border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:10px;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-col-head-findings>span:nth-child(n+4){text-align:center}
.ks-col-head-assets>span:nth-child(3){text-align:center}
.ks-col-head input,.ks-card-check{justify-self:center}
.ks-card-findings .ks-strength-cell{justify-content:center}
.ks-card-findings .ks-level{text-align:center;text-align-last:center}
.ks-card-assets .ks-type-badge{justify-self:center}
.ks-view>.ks-list{margin:8px 16px 0;padding-bottom:16px}
.ks-view>.ks-timeline{margin:6px 16px 0;padding:0 0 16px}
.ks-view>.ks-empty{margin:12px 16px 16px;background:var(--ks-panel-card,#ffffff)}
.ks-view>.ks-pager{padding:0 16px 16px}
/* ===== B-6 segmented tabs, count chips, page-size pager ===== */
.ks-view>.ks-tabs{margin:12px 16px 0;padding:4px;gap:4px;background:var(--ks-panel-head,#e9edf1);border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:12px}
.ks-tab{border:1px solid transparent;border-radius:9px;padding:7px 14px;line-height:1.4}
.ks-tab:hover{background:transparent;color:var(--dsw-alias-label-primary,#1f2328)}
.ks-tab-active,.ks-tab-active:hover{background:var(--ks-panel-card,#ffffff);color:var(--dsw-alias-label-primary,#1f2328);border-color:var(--ks-panel-line,#e1e5ea);border-bottom-color:var(--ks-panel-line,#e1e5ea);box-shadow:0 1px 2px rgba(0,0,0,.06);font-weight:600}
.ks-chips{display:flex;align-items:center;flex-wrap:wrap;gap:6px;flex:1 1 auto;min-width:0}
.ks-chip{appearance:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:999px;background:var(--ks-panel-card,#ffffff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap}
.ks-chip:hover{border-color:var(--ks-act-bd,#b9cfe4);color:var(--dsw-alias-label-primary,#1f2328)}
.ks-chip-active{background:var(--ks-act-bg,#e7eff7);border-color:var(--ks-act-bd,#b9cfe4);color:var(--ks-act-fg,#3c678f);font-weight:600}
.ks-chip-n{font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8b949e)}
.ks-chip-active .ks-chip-n{color:var(--ks-act-fg,#3c678f)}
.ks-pager{justify-content:flex-end;flex-wrap:wrap;gap:8px;padding-top:0}
.ks-pager-total{font-size:12px;color:var(--dsw-alias-label-secondary,#57606a);margin-right:auto}
.ks-pager-size{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-page-size{font:inherit;font-size:12px;height:28px;padding:2px 8px;border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:8px;background:var(--ks-panel-card,#ffffff);color:inherit}
.ks-pager span{font-size:12px;color:var(--dsw-alias-label-secondary,#57606a)}
/* ===== B-7 empty states are centered vertically and horizontally ===== */
.ks-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;min-height:132px;box-sizing:border-box}
.ks-empty-title,.ks-empty-hint{margin:0;text-align:center}
.ks-empty-title,.ks-empty-hint{display:block;width:100%;text-align:center}
.ks-empty>*{max-width:100%;text-align:center;margin-left:auto;margin-right:auto}
/* ===== B-8 real-run fixes: compact linked-item list in asset detail ===== */
.ks-link-list{margin:0;padding:0;display:flex;flex-direction:column;gap:2px;max-height:112px;overflow:auto}
.ks-link-item{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#57606a);white-space:normal;overflow-wrap:anywhere}
/* ===== B-9 merged grade column: one colored select replaces separate level + pre-screen columns ===== */
.ks-level-sev{height:30px;font-size:12.5px;font-weight:600;border-radius:8px;border:1px solid var(--ks-unk-bd,#d4d9de);background:var(--ks-unk-bg,#eef0f2);color:var(--ks-unk-fg,#5f6b73)}
.ks-level-sev[data-tone='critical']{color:var(--ks-crit-fg,#521616);background:var(--ks-crit-bg,#e7bcbc);border-color:var(--ks-crit-bd,#c48a8a)}
.ks-level-sev[data-tone='high']{color:var(--ks-high-fg,#a13c34);background:var(--ks-high-bg,#f9e7e4);border-color:var(--ks-high-bd,#e7c1bc)}
.ks-level-sev[data-tone='medium']{color:var(--ks-med-fg,#7a5a12);background:var(--ks-med-bg,#fbf3dc);border-color:var(--ks-med-bd,#e8d49a)}
.ks-level-sev[data-tone='low']{color:var(--ks-low-fg,#276749);background:var(--ks-low-bg,#e6f2ea);border-color:var(--ks-low-bd,#c5decf)}
/* ===== B-11 custom grade listbox: full control over centering (native select popup cannot be centered reliably) ===== */
.ks-view{overflow:visible}
.ks-card-findings{overflow:visible}
.ks-level-wrap{position:relative;display:flex;align-items:center;min-width:0}
.ks-level-wrap .ks-level-sev{display:flex;align-items:center;justify-content:center;width:100%;height:28px;padding:0 24px;margin:0;font:inherit;font-size:12.5px;font-weight:600;line-height:1;border-radius:8px;border:1px solid var(--ks-unk-bd,#d4d9de);background:var(--ks-unk-bg,#eef0f2);color:var(--ks-unk-fg,#5f6b73);cursor:pointer;box-sizing:border-box}
.ks-level-caret{position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:13px;line-height:1;color:#a0a8b0;pointer-events:none}
.ks-level-menu{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;display:flex;flex-direction:column;padding:4px;background:var(--ks-panel-card,#ffffff);border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.12)}
.ks-level-opt{appearance:none;border:0;background:transparent;font:inherit;font-size:12.5px;line-height:1.4;padding:6px 8px;border-radius:6px;text-align:center;color:var(--dsw-alias-label-primary,#1f2328);cursor:pointer;width:100%}
.ks-level-opt:hover{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.05))}
.ks-level-opt-active{background:var(--ks-act-bg,#e7eff7);color:var(--ks-act-fg,#3c678f);font-weight:600}
.ks-level-wrap .ks-level-sev[data-tone='critical']{color:var(--ks-crit-fg,#521616);background:var(--ks-crit-bg,#e7bcbc);border-color:var(--ks-crit-bd,#c48a8a)}
.ks-level-wrap .ks-level-sev[data-tone='high']{color:var(--ks-high-fg,#a13c34);background:var(--ks-high-bg,#f9e7e4);border-color:var(--ks-high-bd,#e7c1bc)}
.ks-level-wrap .ks-level-sev[data-tone='medium']{color:var(--ks-med-fg,#7a5a12);background:var(--ks-med-bg,#fbf3dc);border-color:var(--ks-med-bd,#e8d49a)}
.ks-level-wrap .ks-level-sev[data-tone='low']{color:var(--ks-low-fg,#276749);background:var(--ks-low-bg,#e6f2ea);border-color:var(--ks-low-bd,#c5decf)}
.ks-level-wrap .ks-level-sev[data-tone='']{color:var(--ks-unk-fg,#5f6b73);background:var(--ks-unk-bg,#eef0f2);border-color:var(--ks-unk-bd,#d4d9de)}
/* ===== R-7 asset parent/child groups ===== */
.ks-asset-group{display:flex;flex-direction:column;gap:8px;min-width:0}
/* ===== B-12 asset parent/child folding tree: chevron column, rail + elbow, same grid ===== */
.ks-col-head-assets{grid-template-columns:18px minmax(0,1fr) 76px 16px}
.ks-col-head-assets>span:nth-child(2){text-align:left}
.ks-col-head-assets>span:nth-child(3){display:flex;justify-content:center;text-align:center}
.ks-view>.ks-col-head.ks-col-head-assets{padding-left:10px;padding-right:10px}
.ks-card-assets .ks-card-head{display:grid;grid-template-columns:18px minmax(0,1fr) 76px 16px;align-items:center;gap:10px;min-height:46px;padding:6px 10px}
.ks-card-assets.ks-asset-leaf .ks-card-head{display:grid;grid-template-columns:18px minmax(0,1fr) 76px 16px;align-items:center;gap:10px;min-height:46px;padding:6px 10px}
.ks-asset-title{display:flex;align-items:center;gap:6px;min-width:0}
.ks-asset-copy{flex:none;appearance:none;border:0;background:transparent;padding:2px 4px;border-radius:4px;font:inherit;font-size:11px;line-height:1.2;color:var(--dsw-alias-label-tertiary,#8b949e);cursor:pointer;white-space:nowrap}
.ks-asset-copy:hover{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1f2328)}
.ks-asset-toggle{appearance:none;border:0;background:transparent;padding:0;margin:0;width:16px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-size:14px;line-height:1;color:#7a848d;cursor:pointer;border-radius:4px}
.ks-asset-chevron{display:block;width:14px;height:14px}
.ks-asset-toggle:hover{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.05))}
.ks-child-count{display:inline-block;margin-left:8px;padding:0 6px;height:18px;line-height:18px;border-radius:9px;font-size:11px;font-weight:500;color:var(--dsw-alias-label-secondary,#57606a);background:var(--ks-unk-bg,#eef0f2);vertical-align:middle}
.ks-asset-children{display:flex;flex-direction:column;gap:8px;min-width:0}
.ks-card-sub{margin-left:0;overflow:visible;position:relative}
.ks-card-sub .ks-card-main{padding-left:2px}
.ks-card-sub .ks-card-head{padding-left:36px}
.ks-card-sub:before{content:'';position:absolute;left:21px;top:-8px;height:31px;width:14px;border-left:1px solid var(--ks-panel-line,#cfd6dd);border-bottom:1px solid var(--ks-panel-line,#cfd6dd);border-bottom-left-radius:6px;pointer-events:none}
.ks-card-sub:not(:last-child):after{content:'';position:absolute;left:21px;top:22px;bottom:-8px;width:1px;background:var(--ks-panel-line,#cfd6dd);pointer-events:none}
.ks-asset-children .ks-card-sub:last-child:before{height:31px}
/* ===== B-13 / R-11b task bar: session-owned task label + manual refresh (no cross-task switcher) ===== */
.ks-refresh-btn{font:inherit;font-size:11px;height:22px;padding:0 8px;border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:6px;background:var(--ks-panel-card,#ffffff);color:var(--dsw-alias-label-secondary,#57606a);cursor:pointer;white-space:nowrap}
.ks-refresh-btn:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.ks-guide .ks-refresh-btn{margin-left:auto;flex:none;align-self:center}
/* ===== repro/request block notes (warnings + copy failure) ===== */
.ks-copy-btn{flex:none;appearance:none;font:inherit;font-size:12px;font-weight:500;line-height:1.4;height:26px;padding:0 10px;border:1px solid var(--ks-act-bd,#b9cfe4);border-radius:7px;background:var(--ks-act-bg,#e7eff7);color:var(--ks-act-fg,#3c678f);cursor:pointer;white-space:nowrap}
.ks-copy-btn:hover{border-color:var(--ks-act-fg,#3c678f)}
.ks-http-note{padding:5px 10px 0;font-size:11px;line-height:1.45;color:var(--ks-med-fg,#7a5a12)}
/* ===== R-12a reproduction tabs: 请求报文 / curl inside 复现 ===== */
.ks-repro{margin:8px 0 10px;border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:10px;background:var(--ks-panel-card,#ffffff);overflow:hidden}
.ks-repro-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-bottom:1px solid var(--ks-panel-line,#e1e5ea);flex-wrap:wrap}
.ks-repro-tabs{display:inline-flex;align-items:center;gap:2px;padding:2px;background:var(--ks-panel-head,#e9edf1);border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:8px}
.ks-repro-tab{appearance:none;border:1px solid transparent;border-radius:6px;padding:3px 10px;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12px;line-height:1.4;cursor:pointer;white-space:nowrap}
.ks-repro-tab-active{background:var(--ks-panel-card,#ffffff);border-color:var(--ks-panel-line,#e1e5ea);color:var(--dsw-alias-label-primary,#1f2328);font-weight:600}
.ks-repro-pre{margin:6px 10px 10px;padding:8px 10px;border:0;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));font-family:ui-monospace,monospace;font-size:11px;line-height:1.5;white-space:pre-wrap;word-break:break-all;max-height:260px;overflow:auto;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-repro-notes{padding:0 10px 10px;font-family:var(--dsw-font-family,inherit);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary,#57606a)}
.ks-repro-notes .ks-md-p{margin:0 0 4px}
/* ===== R-16 results-first landing: notices, sub-tabs, path focus, clickable link items ===== */
.ks-notice{margin:10px 16px 0;padding:8px 12px;border:0.5px solid var(--ks-park-bd,#e3d2a6);border-radius:10px;background:var(--ks-park-bg,#f8f0de);color:var(--ks-park-fg,#7d611d);font-size:12.5px;line-height:1.55}
.ks-subtabs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:10px 16px 0}
.ks-subtab{appearance:none;display:inline-flex;align-items:center;height:28px;padding:0 12px;border:1px solid var(--ks-panel-line,#e1e5ea);border-radius:999px;background:var(--ks-panel-card,#ffffff);color:var(--dsw-alias-label-secondary,#57606a);font:inherit;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap}
.ks-subtab-active{background:var(--ks-act-bg,#e7eff7);border-color:var(--ks-act-bd,#b9cfe4);color:var(--ks-act-fg,#3c678f);font-weight:600}
.ks-card-needs{padding:2px;border-radius:12px}
.ks-needs-row{display:flex;align-items:center;gap:8px;min-width:0;width:100%;padding:8px 10px;appearance:none;border:0;background:transparent;font:inherit;font-size:12.5px;line-height:1.5;text-align:left;color:var(--dsw-alias-label-secondary,#57606a)}
button.ks-needs-row{cursor:pointer}
button.ks-needs-row:hover{color:var(--dsw-alias-label-primary,#1f2328)}
.ks-needs-badge{flex:none;font-size:11px;line-height:20px;height:20px;padding:0 8px;border-radius:6px;background:var(--ks-park-bg,#f8f0de);color:var(--ks-park-fg,#7d611d);border:1px solid var(--ks-park-bd,#e3d2a6)}
.ks-needs-badge[data-kind='pending']{background:var(--ks-unk-bg,#eef0f2);color:var(--ks-unk-fg,#5f6b73);border-color:var(--ks-unk-bd,#d4d9de)}
.ks-needs-title{flex:none;max-width:42%;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#1f2328)}
.ks-needs-gate{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ks-backrow{margin:10px 16px 0}
.ks-back-btn{appearance:none;border:1px solid var(--ks-act-bd,#b9cfe4);border-radius:8px;height:28px;padding:0 10px;background:var(--ks-act-bg,#e7eff7);color:var(--ks-act-fg,#3c678f);font:inherit;font-size:12px;cursor:pointer}
.ks-back-btn:hover{border-color:var(--ks-act-fg,#3c678f)}
.ks-card-findings.ks-finding-focus,.ks-card-assets.ks-asset-focus{background:var(--ks-act-bg,#e7eff7);box-shadow:inset 2px 0 0 var(--ks-act-bd,#b9cfe4)}
.ks-timeline-item.ks-path-focus .ks-timeline-body{background:var(--ks-act-bg,#e7eff7);box-shadow:inset 0 0 0 1px var(--ks-act-bd,#b9cfe4);border-radius:10px;padding:8px 12px 8px 10px}
.ks-timeline-item.ks-path-focus .ks-timeline-title{padding-top:0}
button.ks-link-item{appearance:none;border:0;background:transparent;padding:0;font:inherit;font-size:12.5px;line-height:1.55;text-align:left;cursor:pointer;color:var(--dsw-alias-label-secondary,#57606a)}
button.ks-link-item:hover{color:var(--dsw-alias-label-primary,#1f2328);text-decoration:underline}
`
const KALEIDOSEC_CSS_LITERAL = JSON.stringify(KALEIDOSEC_CSS.trim())

const apply = `
const NS='kaleidosec-dsh';
const KALEIDOSEC_CSS=${KALEIDOSEC_CSS_LITERAL};
// Mount the scoped stylesheet once per plugin lifetime. Uses the same
// ctx.effect(cb,label) + createElement('style') + dataset.plugin pattern as dsh's
// own ui-theme client. Idempotent: strip any same-id tag before inserting, and
// remove ours on dispose. No document in the offline test -> safe no-op.
function mountKaleidosecStyles(ctx){
  ctx.effect(()=>{
    if(typeof document==='undefined'||!document.head) return;
    const id='kaleidosec-dsh';
    document.head.querySelector?.('style[data-plugin="'+id+'"]')?.remove();
    const tag=document.createElement('style');
    tag.dataset.plugin=id;
    tag.textContent=KALEIDOSEC_CSS;
    document.head.appendChild(tag);
    return ()=>{ document.head?.querySelector?.('style[data-plugin="'+id+'"]')?.remove() };
  },'kaleidosec-dsh: styles');
}
const VIEWS=[{id:'findings',order:20,label:'发现'},{id:'path',order:21,label:'推理路径'},{id:'assets',order:22,label:'资产'},{id:'report',order:23,label:'报告'}];
// Gate on the main-view session's projected preset. conversation.view is a
// global slot, so a static registration would show these tabs everywhere.
function presetOf(ctx){
  const snap=ctx.sessions?.list?.getSnapshot?.();
  if(!snap) return undefined;
  const row=Object.values(snap.byId||{}).find(r=>(r?.retainedBy?.mainView??0)>0);
  return row?.projectionValues?.agentPreset;
}
// Read-only loader: the browser half has no filesystem service, so all bytes
// come from the host's workspaceFiles Remote. We only ever call read/list —
// that namespace exposes no write method. Accessing ctx.remote here is legal:
// Cordis inject declares 'remote' and 'remote.workspaceFiles' below; reading an
// undeclared service throws "cannot get property ... without inject", which is
// what previously blanked the view.
async function loadViewData(ctx,sessionId,relBase){
  const rf=ctx.remote?.workspaceFiles;
  if(!rf) return {available:false,reason:'remote-unavailable'};
  const taskRel=relBase||'.kaleidosec';
  const base=String(sessionId)+'/'+taskRel;
  const cache=new Map();
  // viewsFor derives state + findings through a synchronous readFile; we feed
  // it text already fetched over the Remote. viewsFor always names paths under
  // <sessionId>/.kaleidosec/, so strip that prefix and look up cache by relBase.
  const readFile=p=>{
    const relKey=String(p).replace(/^.*?\\.kaleidosec\\//,'');
    return cache.get(base+'/'+relKey)??'';
  };
  const readText=async(rel,opts)=>{
    const res=await rf.read(sessionId,taskRel+'/'+rel,opts??{});
    const body=res&&res.ok?res.value:null;
    if(!body) return null;
    return {text:String(body.text??''),eof:body.eof!==false};
  };
  const stateRes=await readText('state.json');
  if(stateRes===null) return {available:false,reason:'state-unreadable'};
  const stateIncomplete=stateRes.eof===false;
  const stateText=stateRes.text;
  cache.set(base+'/state.json',stateText);
  const state=parseState(stateText);
  if(!state) return {available:false,reason:'state-invalid'};
  // R-16 bounded header reads: only the first viewMeta.maxFindingHeaders (2000)
  // finding files get a header page; the rest are not read and the panel shows
  // an explicit notice. Batches of 16 avoid a long serial remote-read stall;
  // results are cached by file name, so completion order cannot change output.
  const allFindings=findingsOf(state);
  const headerFindings=allFindings.slice(0, viewMeta.maxFindingHeaders);
  const truncated=[];
  const seen=new Set();
  const readHead=async(f)=>{
    const m=/findings\\/(F-\\d+\\.md)/.exec(f);
    if(!m||seen.has(m[1])) return;
    seen.add(m[1]);
    const head=await readText('findings/'+m[1],{limit:80});
    if(head!==null){
      cache.set(base+'/findings/'+m[1],head.text);
      if(!head.eof) truncated.push('findings/'+m[1]);
    }
  };
  for(let i=0;i<headerFindings.length;i+=16){
    await Promise.all(headerFindings.slice(i,i+16).map(readHead));
  }
  truncated.sort();
  // Optional report.md: its Findings table is a fallback source for ratings
  // when a finding's own file omits the rating (real runs vary by model).
  let reportSeverities=null;
  const reportRes=await readText('report.md',{limit:240});
  if(reportRes){ const rs=parseReportSeverities(reportRes.text); if(Object.keys(rs).length) reportSeverities=rs; }
  // derive() appends '/.kaleidosec' to its first argument itself; pass the raw
  // sessionId so its base matches our cache keys above.
  const data=viewsFor(sessionId,readFile);
  if(data&&data.available){
    if(truncated.length) data.truncatedFindings=truncated;
    if(reportSeverities) data.reportSeverities=reportSeverities;
    if(stateIncomplete) data.stateIncomplete=true;
    if(allFindings.length>headerFindings.length){
      data.headersTruncated={read:headerFindings.length,total:allFindings.length};
      data.assetsTruncated=true;
    }
  }
  return data;
}
function apply(ctx){
  mountKaleidosecStyles(ctx);
  const e=require('react/jsx-runtime');
  const React=require('react');
  const h=e.jsx;
  // B-2: inline 16x16 octicon-style glyphs. Stroke paths, no external asset,
  // no icon package — the injected client is a plain JS module with no deps.
  const GLYPHS={
    path:'M4.5 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM4.5 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM11 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM4.5 5.5v5M6 12h3a2 2 0 0 0 2-2V9',
    assets:'M8 0.75a7.25 7.25 0 1 0 0 14.5A7.25 7.25 0 0 0 8 0.75ZM1.25 8h13.5M8 1.4c2.1 2 3.2 4.1 3.2 6.6S10.1 12.6 8 14.6C5.9 12.6 4.8 10.5 4.8 8S5.9 3.4 8 1.4Z',
    findings:'M8 1.25 14.25 4.5v7L8 14.75 1.75 11.5v-7L8 1.25ZM8 4.75v3.5M8 10.5v.1',
    report:'M3.5 1.25h9a1 1 0 0 1 1 1v11.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V2.25a1 1 0 0 1 1-1ZM5.5 5h5M5.5 8h5M5.5 11h3',
  };
  function icon(name,size){
    return h('svg',{viewBox:'0 0 16 16',width:size||14,height:size||14,fill:'none',stroke:'currentColor',strokeWidth:1.3,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':'true',className:'ks-icon',children:h('path',{d:GLYPHS[name]||''})});
  }
  // Severity is a state-provided PRE-SCREEN hint (may be 'low/informational'
  // or a Chinese grade). It only colors a badge; final grading stays human at
  // report time. Verification strength is a separate 1..4 intensity dimension.
  function sevTone(v){
    const s=String(v||'').toLowerCase();
    if(/critical|严重/.test(s)) return 'critical';
    if(/high|高危/.test(s)) return 'high';
    if(/medium|中危/.test(s)) return 'medium';
    if(/low|informational|低危|信息/.test(s)) return 'low';
    return '';
  }
  // Same four-tier vocabulary as the level filter, so the state pre-screen
  // badge and the filter options speak one language (no raw "low/...").
  function sevLabel(v){
    const t=sevTone(v);
    return t==='critical'?'严重':t==='high'?'高危':t==='medium'?'中危':t==='low'?'低危':String(v||'');
  }
  function strengthLevel(v){
    const i=VERIFICATION.indexOf(String(v||''));
    return i<0?0:i+1;
  }
  function statusTone(s){
    const v=String(s||'').toLowerCase();
    if(/deep_dive|深入/.test(v)) return 'deep';
    if(/closed|done|achieved|confirmed|success/.test(v)) return 'success';
    if(/reject|false|error|failed|blocked/.test(v)) return 'error';
    if(/pending|open|ready|warn|parked/.test(v)) return 'warn';
    if(/active|running|claimed|progress/.test(v)) return 'active';
    return '';
  }
  function statusLabel(v){
    const s=String(v||'').toLowerCase();
    if(s==='active'||s==='running'||s==='in_progress'||s==='in-progress') return '进行中';
    if(s==='deep_dive'||s==='deep') return '深入';
    if(s==='parked'||s==='paused') return '挂起';
    if(s==='closed'||s==='done') return '已关闭';
    return String(v||'');
  }
  const PATH_FILTERS=[{value:'',label:'全部状态'},{value:'active',label:'进行中'},{value:'deep_dive',label:'深入'},{value:'parked',label:'挂起'},{value:'closed',label:'已关闭'}];
  const GUIDES={
    path:'决策路线按会话记录顺序串联；颜色表示状态，点击标题展开依据与关联事实。',
    assets:'资产来自工作区记录与发现；按主机去重，可搜索、按类型筛选，点击查看关联。',
    findings:'证据强度表示验证程度（4 格），不是漏洞等级；等级初始取自自动评级，可下拉改档（仅界面态，不落盘）；正式等级由人在报告时终判。',
    report:'报告生成将在后续版本提供；当前仅提供只读查看。',
  };
  // Friendly, low-jargon labels for the protocol evidence-strength ladder.
  function strengthLabel(v){
    const s=String(v||'');
    if(s==='已触发未利用') return '已复现';
    if(s==='完整利用链') return '利用链已验证';
    if(s==='影响证明') return '影响已证实';
    if(s==='疑似') return '待验证';
    return s||'—';
  }
  function strengthHint(v){
    const s=String(v||'');
    if(s==='已触发未利用') return '已用可重放请求复现漏洞存在，尚未进一步验证影响';
    if(s==='完整利用链') return '已验证完整利用步骤';
    if(s==='影响证明') return '已证实实际影响';
    if(s==='疑似') return '仅有疑点，不进入发现页';
    return '证据强度';
  }
  // View-only display aliases for finding section headings. Protocol/report
  // wording is NOT renamed in files; unknown headings fall through unchanged.
  const SECTION_ALIAS={
    '现象':'漏洞描述',
    '复现':'复现步骤',
    '命令':'验证命令',
    '期望输出':'预期结果',
    '预期输出':'预期结果',
    '期望结果':'预期结果',
    '影响与边界':'影响范围',
    '影响':'影响范围',
    '误报检查':'误报排除',
    '修复方向（不执行）':'修复建议（不执行）',
    '修复方向':'修复建议',
    '修复意见（不执行）':'修复建议（不执行）',
    '修复意见':'修复建议',
    '修复建议（不执行）':'修复建议（不执行）',
    '修复建议':'修复建议',
    '前置条件':'前置条件',
  };
  function sectionAlias(t){ return SECTION_ALIAS[t]||t; }
  const BT=String.fromCharCode(96);
  const INLINE_CODE_RE=new RegExp('('+BT+'[^'+BT+']+'+BT+')','g');
  const CODE_FENCE_RE=new RegExp('^'+BT+'{3}');
  function mdInline(text){
    const parts=String(text||'').split(INLINE_CODE_RE);
    return parts.map((p,i)=>p.length>1&&p.startsWith(BT)&&p.endsWith(BT)
      ? h('code',{key:i,className:'ks-inline-code',children:p.slice(1,-1)})
      : p);
  }
  function renderMarkdown(text){
    const lines=String(text||'').replace(/\\r\\n/g,'\\n').split('\\n');
    // The basic-info card above already shows the title and metadata; do not
    // render the finding's leading H1 title + verification metadata bullets again.
    let i=0;
    for(;;){
      while(i<lines.length&&lines[i].trim()==='') i++;
      if(i<lines.length&&/^#\\s+/.test(lines[i])){ i++; continue; }
      if(i<lines.length&&/^\\s*[-*]\\s+(verification|asset|path|facts|recorded)\\s*:/.test(lines[i])){ i++; continue; }
      break;
    }
    const out=[]; let key=0;
    while(i<lines.length){
      const line=lines[i];
      if(CODE_FENCE_RE.test(line)){
        i++; const code=[];
        while(i<lines.length&&!CODE_FENCE_RE.test(lines[i])){ code.push(lines[i]); i++; }
        i++;
        out.push(h('pre',{key:key++,className:'ks-code',children:code.join('\\n')}));
        continue;
      }
      const hm=/^(#{1,3})\\s+(.*)$/.exec(line);
      if(hm){
        const lvl=hm[1].length;
        out.push(h('div',{key:key++,className:'ks-md-h'+(lvl>=3?' ks-md-h3':''),children:sectionAlias(hm[2].trim())}));
        i++; continue;
      }
      if(/^\\s*[-*]\\s+/.test(line)){
        const items=[];
        while(i<lines.length&&/^\\s*[-*]\\s+/.test(lines[i])){ items.push(lines[i].replace(/^\\s*[-*]\\s+/,'')); i++; }
        out.push(h('ul',{key:key++,className:'ks-md-ul',children:items.map((it,j)=>h('li',{key:j,children:mdInline(it)}))}));
        continue;
      }
      if(line.trim()===''){ i++; continue; }
      const para=[];
      while(i<lines.length&&lines[i].trim()!==''&&!CODE_FENCE_RE.test(lines[i])&&!/^#{1,3}\\s+/.test(lines[i])&&!/^\\s*[-*]\\s+/.test(lines[i])){ para.push(lines[i]); i++; }
      out.push(h('p',{key:key++,className:'ks-md-p',children:mdInline(para.join(' '))}));
    }
    return out;
  }
  function renderBasic(entries){
    const kids=[];
    entries.forEach((e,i)=>{
      if(!e||e.value==null||e.value==='') return;
      kids.push(h('div',{key:'k'+i,className:'ks-basic-k',children:e.label}));
      kids.push(h('div',{key:'v'+i,className:'ks-basic-v',children:e.value}));
    });
    return kids.length?h('div',{className:'ks-basic',children:kids}):null;
  }
  // R-9c: copy helper for the raw HTTP request packet. navigator.clipboard is
  // the primary path; a hidden textarea + execCommand is the fallback when the
  // page refuses clipboard permission (the view itself never writes files).
  function copyText(text){
    const fallback=()=>{
      try{
        if(typeof document==='undefined'||!document.body) return false;
        const ta=document.createElement('textarea');
        ta.value=text; ta.setAttribute('readonly',''); ta.style.position='fixed'; ta.style.opacity='0';
        document.body.appendChild(ta); ta.select();
        const ok=typeof document.execCommand==='function'&&document.execCommand('copy');
        document.body.removeChild(ta);
        return !!ok;
      }catch(e){ return false; }
    };
    try{
      if(typeof navigator!=='undefined'&&navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
        return navigator.clipboard.writeText(text).then(()=>true).catch(()=>fallback());
      }
    }catch(e){}
    return Promise.resolve(fallback());
  }
  // R-14: split a finding body into sub-blocks while respecting fenced code.
  function splitSubBlocks(lines){
    const out=[]; let cur={title:'',lines:[]}; let inFence=false;
    const isFence=l=>String(l).trim().startsWith(BT+BT+BT);
    for(const raw of lines){
      if(isFence(raw)){ inFence=!inFence; cur.lines.push(raw); continue; }
      const hm=!inFence?/^#{3,4}\\s+(.+?)\\s*$/.exec(raw.trim()):null;
      if(hm){ if(cur.title||cur.lines.some(l=>l.trim())) out.push(cur); cur={title:hm[1].trim(),lines:[]}; }
      else cur.lines.push(raw);
    }
    if(cur.title||cur.lines.some(l=>l.trim())) out.push(cur);
    return out;
  }
  function sectionSlot(alias){
    return (alias==='修复建议（不执行）'||alias==='修复建议')?'修复建议':alias;
  }
  function splitTopSections(text){
    const src=String(text||'').replace(/\\r\\n/g,'\\n');
    const lines=src.split('\\n');
    const pre=[]; const secs=[]; let cur=null;
    for(const line of lines){
      const m=/^##\\s+(.+?)\\s*$/.exec(line);
      if(m){ const alias=sectionAlias(m[1].trim()); cur={alias,slot:sectionSlot(alias),heading:line,body:[]}; secs.push(cur); }
      else if(cur) cur.body.push(line);
      else pre.push(line);
    }
    return {pre,secs};
  }
  // R-14: canonical top-level order. Kept as a string transform so existing
  // callers/tests still see the ordered markdown; remediation aliases share one slot.
  function reorderSections(text){
    const parsed=splitTopSections(text);
    if(parsed.secs.length<2) return String(text||'').replace(/\\r\\n/g,'\\n');
    const order=['漏洞描述','复现步骤','误报排除','影响范围','修复建议'];
    const rank=s=>{ const i=order.indexOf(s.slot); return i<0?99:i; };
    const idx=parsed.secs.map((_,i)=>i).sort((a,b)=>{ const ra=rank(parsed.secs[a]),rb=rank(parsed.secs[b]); return ra!==rb?ra-rb:a-b; });
    return [...parsed.pre,...idx.flatMap(i=>[parsed.secs[i].heading,...parsed.secs[i].body])].join('\\n');
  }
  function mergeExpectedBlocks(blocks){
    const seen=new Set(); const lines=[];
    for(const b of (blocks||[])) for(const raw of String(b||'').split('\\n')){
      const t=raw.trim(); if(!t||seen.has(t)) continue; seen.add(t); lines.push(t);
    }
    return lines.join('\\n');
  }
  function renderReproWidget(r,packet,cmd,copiedReq,setCopiedReq,reproTab,setReproTab){
    const tabs=[];
    if(packet.found) tabs.push('packet');
    if(cmd.found) tabs.push('curl');
    if(!tabs.length) return null;
    const curKey=String(r.id);
    const chosen=(reproTab&&reproTab[curKey])||'packet';
    const active=tabs.indexOf(chosen)>=0?chosen:tabs[0];
    const src=active==='curl'?cmd:packet;
    const raw=src.raw||'';
    const ckey=curKey+':'+active;
    const cstate=copiedReq&&copiedReq[ckey];
    const label=active==='curl'?'命令':'请求报文';
    const copyBtn=src.complete?h('button',{type:'button',className:'ks-copy-btn',title:'复制完整'+label+'原文',onClick:()=>{copyText(raw).then(ok=>{if(setCopiedReq) setCopiedReq({...(copiedReq||{}),[ckey]:ok?'ok':'fail'})})},children:cstate==='ok'?'已复制':(cstate==='fail'?'复制失败':'复制'+label)}):null;
    const tabBtn=(k)=>h('button',{key:k,type:'button',className:'ks-repro-tab'+(active===k?' ks-repro-tab-active':''),onClick:()=>{ if(setReproTab) setReproTab({...(reproTab||{}),[curKey]:k}); },children:k==='curl'?'curl':'请求报文'});
    const warn=!src.complete?(active==='curl'?'命令可能被截断，请在工作区查看原始文件。':'请求包可能被截断，请在工作区查看原始文件。'):null;
    const failNote=cstate==='fail'?'自动复制不可用：下方为完整原文，请手动全选复制。':null;
    const notes=src.notes?renderMarkdown(src.notes):[];
    return h('div',{className:'ks-repro',children:[
      h('div',{className:'ks-repro-head',children:[
        h('div',{className:'ks-repro-tabs',children:tabs.map(tabBtn)}),
        copyBtn,
      ]}),
      warn?h('div',{className:'ks-http-note',children:warn}):null,
      failNote?h('div',{className:'ks-http-note',children:failNote}):null,
      raw?h('pre',{className:'ks-code ks-repro-pre',children:raw}):null,
      notes.length?h('div',{className:'ks-repro-notes',children:notes}):null,
    ]});
  }
  function renderReproBody(section,widget,expected,keyBase){
    const blocks=splitSubBlocks(section.body||[]);
    const pre=[]; const lead=[]; const rest=[];
    for(const b of blocks){
      const alias=b.title?sectionAlias(b.title):'';
      if(b.title&&/^(?:前置条件|前提条件|前置要求)/.test(alias)) pre.push({...b,alias});
      else if(!b.title) lead.push(b);
      else rest.push({...b,alias});
    }
    const out=[];
    const mdBlock=(key,text)=>{ const nodes=renderMarkdown(text); return nodes.length?h('div',{key,className:'ks-md-block',children:nodes}):null; };
    pre.forEach((b,i)=>{
      if(b.alias) out.push(h('div',{key:keyBase+':pre-h:'+i,className:'ks-md-h ks-md-h3',children:b.alias}));
      const md=mdBlock(keyBase+':pre:'+i,(b.lines||[]).join('\\n'));
      if(md) out.push(md);
    });
    lead.forEach((b,i)=>{ const md=mdBlock(keyBase+':lead:'+i,(b.lines||[]).join('\\n')); if(md) out.push(md); });
    if(widget) out.push(widget);
    rest.forEach((b,i)=>{
      if(b.alias) out.push(h('div',{key:keyBase+':step-h:'+i,className:'ks-md-h ks-md-h3',children:b.alias}));
      const md=mdBlock(keyBase+':step:'+i,(b.lines||[]).join('\\n'));
      if(md) out.push(md);
    });
    const expText=mergeExpectedBlocks(expected&&expected.blocks);
    if(expText){
      out.push(h('div',{key:keyBase+':exp-h',className:'ks-md-h ks-md-h3',children:'预期结果'}));
      const md=mdBlock(keyBase+':exp',expText);
      if(md) out.push(md);
    }
    return out;
  }
  function renderFindingDetail(r,copiedReq,setCopiedReq,reproTab,setReproTab,jumpToPath,jumpToAsset,resolveAsset){
    const verText=r.verification
      ?(strengthLabel(r.verification)+'：'+strengthHint(r.verification))
      :'—';
    const assetVal=r.assetOriginal||r.asset||'';
    const assetResolved=assetVal&&resolveAsset?resolveAsset(assetVal):'';
    const basic=renderBasic([
      {label:'漏洞名称',value:r.title||r.id},
      {label:'关联资产',value:assetResolved?linkList([assetResolved],a=>a,a=>()=>jumpToAsset(a)):(assetVal||'—')},
      {label:'漏洞地址',value:r.asset?h('span',{title:r.vulnPath||'',children:r.asset}):'—'},
      {label:'证据强度',value:verText},
      {label:'当前等级',value:(()=>{const lv=r.shownLevel||r.severity||'';return lv&&sevTone(lv)?h('span',{className:'ks-sev','data-tone':sevTone(lv),title:'初始取自自动评级，可下拉改档（仅界面态，不落盘），非最终等级',children:sevLabel(lv)}):(lv||'待确认')})()},
      {label:'关联路径',value:r.path?linkList([{id:r.path,title:r.pathTitle||r.path}],p=>p.title||p.id,p=>()=>jumpToPath(p.id)):'—'},
      {label:'关联事实',value:linkList(r.factItems||[],f=>f.fact||'（未记录事实摘要）',f=>f.path?()=>jumpToPath(f.path):null)},
      {label:'记录时间',value:r.recorded?formatRecorded(r.recorded):'—'},
    ]);
    const packet=extractHttpPacket(r.detail||'');
    const command=extractCommandBlock(packet.text||'');
    const widget=renderReproWidget(r,packet,command,copiedReq,setCopiedReq,reproTab,setReproTab);
    const ordered=reorderSections(command.text||'');
    const expected=extractExpectedBlocks(ordered);
    const parsed=splitTopSections(expected.text);
    const body=[];
    const preNodes=renderMarkdown((parsed.pre||[]).join('\\n'));
    if(preNodes.length) body.push(h('div',{key:'pre-b',className:'ks-md-block',children:preNodes}));
    const hasReal=(parsed.secs||[]).length>0;
    let secs=(parsed.secs||[]).slice();
    if(!secs.some(s=>s.slot==='复现步骤')&&(widget||(expected.blocks&&expected.blocks.length))) secs.push({alias:'复现步骤',slot:'复现步骤',heading:'## 复现',body:[]});
    if(hasReal&&!secs.some(s=>s.slot==='修复建议')){
      const fb=String(r.reportRemediation||'').trim();
      if(fb) secs.push({alias:'修复建议',slot:'修复建议',heading:'## 修复建议',body:[],fallback:fb});
    }
    const order=['漏洞描述','复现步骤','误报排除','影响范围','修复建议'];
    const rank=s=>{ const i=order.indexOf(s.slot); return i<0?99:i; };
    secs=secs.map((s,i)=>({...s,_i:i})).sort((a,b)=>{ const ra=rank(a),rb=rank(b); return ra!==rb?ra-rb:a._i-b._i; });
    secs.forEach((s,i)=>{
      const head=s.slot==='复现步骤'
        ?h('div',{key:'sec-h:'+i,className:'ks-md-h',children:'复现步骤'})
        :h('div',{key:'sec-h:'+i,className:'ks-md-h',children:s.alias});
      body.push(head);
      if(s.slot==='复现步骤'){
        const nodes=renderReproBody(s,widget,expected,'repro'+i);
        nodes.forEach(n=>body.push(n));
      } else if(s.fallback){
        const nodes=renderMarkdown(s.fallback);
        if(nodes.length) body.push(h('div',{key:'sec-b:'+i,className:'ks-md-block',children:nodes}));
      } else {
        const nodes=renderMarkdown((s.body||[]).join('\\n'));
        if(nodes.length) body.push(h('div',{key:'sec-b:'+i,className:'ks-md-block',children:nodes}));
      }
    });
    return h('div',{className:'ks-detail',children:[
      basic,
      h('div',{className:'ks-detail-body',children:body.length?body:[h('div',{key:'empty',className:'ks-md-p',children:'（该发现文件没有可展示的正文内容）'})]}),
      r.truncated?h('div',{className:'ks-detail-note',children:'仅显示前 80 行；完整内容请在工作区查看原始 findings 文件。'}):null,
    ]});
  }
  function linkList(items,render,onPick){
    const arr=(items||[]).map((it,i)=>({it,i})).filter(x=>render(x.it,x.i));
    if(!arr.length) return '—';
    return h('div',{className:'ks-link-list',children:arr.map(x=>{
      const it=x.it,i=x.i;
      const t=String(render(it,i));const fn=onPick?onPick(it,i):null;
      return fn?h('button',{key:i,type:'button',className:'ks-link-item',title:t,onClick:fn,children:t}):h('div',{key:i,className:'ks-link-item',title:t,children:t});
    })});
  }
  function renderAssetDetail(r,jumpToPath,jumpToFinding){
    const findItems=r.findingRows||[];
    const factItems=r.facts||[];
    const pathItems=r.pathTitles||[];
    return h('div',{className:'ks-detail ks-detail-solo',children:renderBasic([
      {label:'资产类型',value:r.type||'其他'},
      {label:'关联发现',value:linkList(findItems,f=>f.title||f.id,f=>()=>jumpToFinding(f.id))},
      {label:'关联事实',value:linkList(factItems,f=>f.text||'（未记录事实摘要）')},
      {label:'关联路径',value:linkList(pathItems,p=>p.title||p.id,p=>()=>jumpToPath(p.id))},
    ])});
  }
  function renderPathDetail(r){
    const allFacts=r.facts||[];
    const facts=allFacts.length
      ?[h('ul',{key:'facts',className:'ks-md-ul',children:allFacts.slice(0,20).map(f=>h('li',{key:f.id,children:f.fact||'（未记录事实摘要）'}))}),allFacts.length>20?h('div',{key:'facts-more',className:'ks-detail-note',children:'另有 '+(allFacts.length-20)+' 条已确认事实未在此展开（完整见 state.json）'}):null]
      :'—';
    const entries=[{label:'处理依据',value:r.why||'—'}];
    if(r.parked) entries.push({label:'重开条件',value:r.reactivate||'—'});
    if(r.homogeneous) entries.push({label:'同构说明',value:'同构面只做一次交叉核验 / 抽样，非穷尽'});
    entries.push({label:'已确认事实',value:facts});
    entries.push({label:'请求记录',value:(r.reqs&&r.reqs.length)?('共 '+r.reqs.length+' 条'):'—'});
    return h('div',{className:'ks-detail ks-detail-solo',children:renderBasic(entries)});
  }
  function pathLegend(){
    return h('div',{className:'ks-legend',children:[
      {t:'active',l:'进行中'},{t:'deep',l:'深入'},{t:'warn',l:'挂起'},{t:'success',l:'已关闭'},
    ].map(o=>h('span',{key:o.t,className:'ks-legend-item',children:[h('i',{className:'ks-legend-dot','data-tone':o.t}),o.l]}))});
  }
  // R-10: no in-memory snapshot map is needed — each session's task lives in its
  // own .kaleidosec/tasks/<sessionId>/ directory, so results cannot be overwritten.
  const Panel=(props)=>{
    // Data comes from the loader below via useEffect, not from an entry-level
    // inject. Entry inject itself is supported in this slot (verified against
    // dsh runtime source 2026-12-17): the earlier blank view was caused by the
    // factory reading undeclared services, not by the renderer dropping it.
    // Standard props + an effect loader keep the data path explicit and safe.
    const [tab,setTab]=React.useState('findings');
    const [level,setLevel]=React.useState('');
    const [selected,setSelected]=React.useState({});
    const [picked,setPicked]=React.useState({});
    const [page,setPage]=React.useState(0);
    const [open,setOpen]=React.useState({});
    const [assetQuery,setAssetQuery]=React.useState('');
    const [assetType,setAssetType]=React.useState('');
    const [findingQuery,setFindingQuery]=React.useState('');
    const [pathFilter,setPathFilter]=React.useState('');
    const [data,setData]=React.useState(undefined);
    const [batchLevel,setBatchLevel]=React.useState('');
    const [pageSize,setPageSize]=React.useState(viewMeta.pageSize);
    const [levelOpen,setLevelOpen]=React.useState({});
    const [expandedAssets,setExpandedAssets]=React.useState({});
    const [refreshTick,setRefreshTick]=React.useState(0);
    const [copiedReq,setCopiedReq]=React.useState({});
    const [reproTab,setReproTab]=React.useState({});
    const [pathFocus,setPathFocus]=React.useState('');
    const [tabMemory,setTabMemory]=React.useState({});
    const [returnTo,setReturnTo]=React.useState(null);
    const [findingFocus,setFindingFocus]=React.useState('');
    const [assetFocus,setAssetFocus]=React.useState('');
    const [resultView,setResultView]=React.useState('list');
    const [needsPage,setNeedsPage]=React.useState(0);
    const [needsFilter,setNeedsFilter]=React.useState('');
    const [needsQuery,setNeedsQuery]=React.useState('');
    const sessionId=props?.sessionId;
    const isPreset=presetOf(ctx)===PRESET_ID;
    React.useEffect(()=>{
      // Never hit the Remote for non-Kaleidosec sessions, and never before a
      // sessionId is bound. once-per-file-at-view-open: no polling; background
      // re-reads are event-driven from the workspaceFiles.changes stream (with a
      // 10s visible-only poll fallback when the stream is unavailable or ends);
      // the manual refresh button bumps refreshTick to re-run the initial load.
      if(!isPreset||!sessionId) { setData(undefined); return }
      let alive=true, seq=0, debounce=null, pollTimer=null, polling=false, hadData=false;
      const rel='.kaleidosec/tasks/'+String(sessionId);
      const reload=()=>{
        const my=++seq;
        loadViewData(ctx,sessionId,rel).then(d=>{
          if(!alive||my!==seq) return;
          if(d&&d.available) hadData=true;
          if((d&&d.available)||!hadData) setData(d);
        }).catch(()=>{ if(alive&&my===seq&&!hadData) setData({available:false,reason:'load-error'}) });
      };
      setData(undefined); // initial load: never show the previous session's view
      reload();
      const schedule=()=>{ if(debounce) clearTimeout(debounce); debounce=setTimeout(()=>{ debounce=null; reload(); },250); };
      const startPoll=()=>{ if(polling) return; polling=true; pollTimer=setInterval(()=>{ if(typeof document!=='undefined'&&document.visibilityState&&document.visibilityState!=='visible') return; reload(); },10000); };
      const rf=ctx.remote?.workspaceFiles;
      let controller=null;
      if(rf&&typeof rf.changes==='function'&&typeof AbortController!=='undefined'){
        try{
          controller=new AbortController();
          const stream=rf.changes(sessionId,rel,controller.signal);
          (async()=>{ try{ for await(const frame of stream){ if(!alive) break; if(frame&&frame.kind==='change') schedule(); } }catch(e){} if(alive) startPoll(); })();
        }catch(e){ startPoll(); }
      } else startPoll();
      return ()=>{ alive=false; if(debounce) clearTimeout(debounce); if(pollTimer) clearInterval(pollTimer); try{ if(controller) controller.abort(); }catch(e){} };
    },[sessionId,isPreset,refreshTick]);
    const refreshBtn=h('button',{type:'button',className:'ks-refresh-btn',title:'重新读取本会话任务（手动刷新，不轮询）',onClick:()=>{setPathFocus('');setRefreshTick(t=>t+1)},children:'刷新'});
    if(!isPreset) return h('div',{className:'ks-empty',children:'This view belongs to the Kaleidosec preset'});
    if(data===undefined) return h('div',{className:'ks-empty',children:'Kaleidosec view is loading'});
    if(!data?.available){
      const reason=data?.reason||'';
      const bad=reason==='state-invalid';
      const title=bad?'本会话任务状态不可读':'本会话还没有任务记录';
      const hint=bad?'本会话任务目录里的 state.json 不是有效 JSON':'本会话的结果会写到 .kaleidosec/tasks/'+String(sessionId||'')+'/ ；模型开工后点「刷新」';
      return h('div',{className:'ks-view',children:[
        h('div',{className:'ks-guide',children:[h('span',{className:'ks-note',children:title}),refreshBtn]}),
        h('div',{className:'ks-empty',children:h('div',{className:'ks-empty-hint',children:hint})}),
      ]});
    }
    const engId=String((data.state&&data.state.engagement_id)||'').trim()||'未命名任务';
    const mismatch=!!(data.state&&data.state.session_id&&String(data.state.session_id)!==String(sessionId||''));
    const mismatchLabel='本会话任务：'+engId+'（目录名与内容不符）';
    // R-16: derive lazily per tab. pathNodes is indexed O(P+C) and cheap; the
    // expensive O(A x (C+R)) asset matching only runs for the one asset opened,
    // and finding rows are only derived on the findings/assets tabs.
    const nodes=pathNodes(data);
    const rows=(tab==='findings'||tab==='assets')?findingRows(data):[];
    const assets=tab==='assets'?assetList(data):[];
    const assetTypes=Array.from(new Set(assets.map(a=>a.type||'其他')));
    // Group same-host port variants under their bare host (e.g. 192.0.2.10
    // as parent, 192.0.2.10:443 as child). Works on the type-filtered list:
    // if only the port asset matches the filter it becomes a standalone row.
    const groupAssets=(list)=>{
      const map=new Map(list.map(a=>[a.value,a]));
      const childMap=new Map(), childVals=new Set();
      for(const a of list){
        const m=/^(.+):(\\d+)$/.exec(a.value);
        const p=m&&map.get(m[1]);
        if(p&&p!==a){ const arr=childMap.get(p.value)||[]; arr.push(a); childMap.set(p.value,arr); childVals.add(a.value); }
      }
      return list.filter(a=>!childVals.has(a.value)).map(a=>{
        const kids=childMap.get(a.value)||[];
        if(!kids.length) return a;
        return {...a,_children:kids,searchText:[a.value,a.type,...kids.map(k=>k.value+' '+k.type)].join(' ')};
      });
    };
    const assetRowsShown=groupAssets(assetType?assets.filter(a=>a.type===assetType):assets);
    const filterPathList=(ns)=>pathFilter?(pathFilter==='parked'?ns.filter(n=>isParkedStatus(n.status)):ns.filter(n=>String(n.status||'').toLowerCase()===pathFilter)):ns;
    const pathList=filterPathList(nodes);
    const findingsCount=(data.findings||[]).length;
    const parkedNodes=nodes.filter(n=>n.parked);
    const pendingItems=Array.isArray(data.pending)?data.pending.filter(Boolean):[];
    const needsRows=[
      ...parkedNodes.map(n=>({id:'pk:'+n.id,kind:'parked',title:n.title||n.id,gate:n.reactivate||n.why||'—',pathId:n.id})),
      ...pendingItems.map((q,i)=>({id:'pd:'+i,kind:'pending',title:String(q.item||q.id||'—'),gate:String(q.waiting_on||q.waiting||'—')})),
    ];
    const needsAll=needsRows.length;
    const nq=needsQuery.trim().toLowerCase();
    const needsByQuery=needsRows.filter(r=>!nq||((r.title+' '+r.gate).toLowerCase().includes(nq)));
    const needsFiltered=needsFilter?needsByQuery.filter(r=>r.kind===needsFilter):needsByQuery;
    const needsTotal=needsFiltered.length;
    const needsChips=[
      {value:'',label:'全部',n:needsByQuery.length},
      {value:'parked',label:'挂起',n:needsByQuery.filter(r=>r.kind==='parked').length},
      {value:'pending',label:'待确认',n:needsByQuery.filter(r=>r.kind==='pending').length},
    ];
    const needsMaxPage=Math.max(0,Math.ceil(needsTotal/pageSize)-1);
    const safeNeedsPage=Math.min(needsPage,needsMaxPage);
    const needsShown=needsFiltered.slice(safeNeedsPage*pageSize,safeNeedsPage*pageSize+pageSize);
    const list=tab==='assets'?assetRowsShown:tab==='findings'?rows:tab==='report'?[]:pathList;
    // Level pre-screening applies only to findings (the only rows carrying a
    // verification field and the only tab with the level control). Asset rows
    // have no verification field and must still render + paginate; a stale
    // level left over from the findings tab must not filter them out.
    const effectiveLevel=tab==='findings'?level:'';
    const query=tab==='assets'?assetQuery:tab==='findings'?findingQuery:'';
    let paged;
    if(viewMeta.paginate.includes(tab)){
      const firstPass=prefilter(list,effectiveLevel,selected,0,query,pageSize);
      const maxPage=Math.max(0,Math.ceil(firstPass.total/pageSize)-1);
      const safePage=Math.min(page,maxPage);
      paged=safePage===0?firstPass:prefilter(list,effectiveLevel,selected,safePage,query,pageSize);
    } else paged={rows:list,total:list.length,page:0};
    const multi=viewMeta.multiSelect.includes(tab);
    // Count chips: same dimension the existing filters use (asset type / human
    // pre-screen level). Counts follow the active search query and are UI-only.
    const levelChips=[{value:'',label:'全部'},{value:viewMeta.placeholder,label:viewMeta.placeholder},...viewMeta.levels.map(l=>({value:l,label:l}))]
      .map(o=>({...o,n:prefilter(rows,o.value,selected,0,findingQuery).total}));
    const assetChips=[{value:'',label:'全部',n:prefilter(assets,'',{},0,assetQuery).total}]
      .concat(assetTypes.map(t=>({value:t,label:t,n:prefilter(assets.filter(a=>a.type===t),'',{},0,assetQuery).total})));
    const chipRow=(list,current,onPick,title)=>h('div',{className:'ks-chips',title:title||'',children:list.map(o=>h('button',{key:o.value||'all',type:'button',className:'ks-chip'+(current===o.value?' ks-chip-active':''),'data-value':o.value,onClick:()=>onPick(o.value),children:[o.label,h('span',{className:'ks-chip-n',children:String(o.n)})]}))});
    // UI-only pre-screen marks: per-row grade override and multi-select batch
    // marking. Both live in React state for this view session only and are
    // never written to disk or sent over the Remote.
    const pickedCount=Object.keys(picked).filter(id=>picked[id]).length;
    const allPagePicked=paged.rows.length>0&&paged.rows.every(r=>picked[r.id]);
    const toggleAllPage=checked=>{
      const nxt={...picked};
      paged.rows.forEach(r=>{ if(checked) nxt[r.id]=true; else delete nxt[r.id] });
      setPicked(nxt);
    };
    const goPage=p=>{setPage(p);setPicked({});setBatchLevel('');setLevelOpen({})};
    const clearPicked=()=>{setPicked({});setBatchLevel('');setLevelOpen({})};
    const snapshot=()=>({open,page,picked,levelOpen,batchLevel,expandedAssets,resultView,needsPage});
    const totalOf=(t)=>{
      if(t==='findings') return prefilter(findingRows(data),level,selected,0,findingQuery,pageSize).total;
      if(t==='assets'){const a=assetList(data);return prefilter(groupAssets(assetType?a.filter(x=>x.type===assetType):a),'',{},0,assetQuery,pageSize).total;}
      if(t==='path') return prefilter(filterPathList(pathNodes(data)),'',{},0,'',pageSize).total;
      return 0;
    };
    const switchTab=(next)=>{
      if(next===tab) return;
      setReturnTo(null);setFindingFocus('');setAssetFocus('');setPathFocus('');
      const saved={...tabMemory,[tab]:snapshot()};
      const mem=saved[next]||{};
      const maxP=Math.max(0,Math.ceil(totalOf(next)/pageSize)-1);
      const pg=Math.min(mem.page||0,maxP);
      saved[next]={...mem,page:pg};
      setTabMemory(saved);
      setTab(next);
      setOpen(mem.open||{});
      setPicked(mem.picked||{});
      setLevelOpen(mem.levelOpen||{});
      setBatchLevel(mem.batchLevel||'');
      setExpandedAssets(mem.expandedAssets||{});
      if(next==='findings'){
        setResultView(mem.resultView||'list');
        const maxN=Math.max(0,Math.ceil((parkedNodes.length+pendingItems.length)/pageSize)-1);
        setNeedsPage(Math.min(mem.needsPage||0,maxN));
      }
      setPage(pg);
    };
    const goJump=(next,build)=>{
      const saved={...tabMemory,[tab]:snapshot()};
      const mem=saved[next]||{};
      const base={open:mem.open||{},page:mem.page||0,picked:mem.picked||{},levelOpen:mem.levelOpen||{},batchLevel:mem.batchLevel||'',expandedAssets:mem.expandedAssets||{},resultView:mem.resultView||'list',needsPage:mem.needsPage||0};
      const tgt=build(base)||{};
      saved[next]={...base,...tgt};
      setTabMemory(saved);
      setTab(next);
      setOpen(saved[next].open);
      setPage(saved[next].page);
      setPicked(saved[next].picked);
      setLevelOpen(saved[next].levelOpen);
      setBatchLevel(saved[next].batchLevel);
      setExpandedAssets(saved[next].expandedAssets);
      if(next==='findings'){setResultView(saved[next].resultView);setNeedsPage(saved[next].needsPage);}
      setFindingFocus('');setAssetFocus('');setPathFocus('');
    };
    const resolveAsset=(target)=>{
      const raw=String(target||'').trim();
      if(!raw) return '';
      const vals=data.assets||[];
      if(vals.indexOf(raw)>=0) return raw;
      let best='';
      for(const v of vals){ if(assetMatches(v,raw)&&v.length>best.length) best=v; }
      return best;
    };
    const scrollToSel=(sel)=>{
      if(typeof document==='undefined') return;
      setTimeout(()=>{try{const el=document.querySelector(sel);if(el&&typeof el.scrollIntoView==='function')el.scrollIntoView({block:'center',behavior:'smooth'})}catch(e){}},80);
    };
    const jumpToPath=(id)=>{
      if(!id) return false;
      const ns=pathNodes(data);
      const idx=ns.findIndex(n=>n.id===id);
      if(idx<0) return false;
      const src=tab==='assets'?'assets':'findings';
      setReturnTo({tab:src,label:src==='assets'?'资产':'发现'});
      setPathFilter('');
      goJump('path',base=>({open:{...(base.open||{}),[id]:true},page:Math.floor(idx/pageSize)}));
      setPathFocus(id);
      scrollToSel('.ks-path-focus');
      return true;
    };
    const jumpToFinding=(findingId)=>{
      if(!findingId) return false;
      const all=findingRows(data);
      const sorted=prefilter(all,'',{},0,'',Math.max(1,all.length)).rows;
      const idx=sorted.findIndex(x=>x.id===findingId);
      if(idx<0) return false;
      setReturnTo({tab:'assets',label:'资产'});
      setLevel('');setFindingQuery('');
      goJump('findings',base=>{
        const pg=Math.floor(idx/pageSize);
        const key=idx%pageSize;
        return {open:{...(base.open||{}),[key]:true},page:pg,resultView:'list'};
      });
      setFindingFocus(findingId);
      scrollToSel('.ks-finding-focus');
      return true;
    };
    const jumpToAsset=(target)=>{
      const raw=String(target||'').trim();
      if(!raw) return false;
      const match=resolveAsset(raw);
      if(!match) return false;
      const grouped=groupAssets(assetList(data));
      let topIdx=-1, childOf='';
      for(let i=0;i<grouped.length;i++){
        const g=grouped[i];
        if(g.value===match){topIdx=i;break;}
        const kids=g._children||[];
        if(kids.some(k=>k.value===match)){topIdx=i;childOf=g.value;break;}
      }
      if(topIdx<0) return false;
      setReturnTo({tab:'findings',label:'发现'});
      setAssetType('');setAssetQuery('');
      goJump('assets',base=>{
        const pg=Math.floor(topIdx/pageSize);
        const key=topIdx%pageSize;
        const open={...(base.open||{})};
        const exp={...(base.expandedAssets||{})};
        if(childOf){exp[childOf]=true;open['sub:'+match]=true;} else {open[key]=true;}
        return {open,page:pg,expandedAssets:exp};
      });
      setAssetFocus(match);
      scrollToSel('.ks-asset-focus');
      return true;
    };
    const setMark=(id,v)=>{
      const nxt={...selected};
      const row=rows.find(x=>x.id===id);
      const auto=(row&&row.severity)||'';
      const def=auto||viewMeta.placeholder;
      if(!v || v===def) delete nxt[id]; else nxt[id]=v;
      setSelected(nxt); setPage(0); setLevelOpen({});
    };
    const applyBatch=()=>{
      if(!batchLevel) return;
      const nxt={...selected};
      for(const id of Object.keys(picked)) if(picked[id]) {
        const row=rows.find(x=>x.id===id);
        const auto=(row&&row.severity)||'';
        if(batchLevel===(auto||viewMeta.placeholder)) delete nxt[id]; else nxt[id]=batchLevel;
      }
      setSelected(nxt); setPicked({}); setBatchLevel(''); setPage(0); setLevelOpen({});
    };
    const renderCard=(r,i)=>{
      if(tab==='findings'){
        const curLevel=selected[r.id]||r.severity||viewMeta.placeholder;
        const tone=sevTone(selected[r.id]||r.severity||'');
        const opened=!!(levelOpen&&levelOpen[r.id]);
        return h('div',{className:'ks-card ks-card-findings'+(findingFocus===r.id?' ks-finding-focus':''),key:r.id||i,children:[
          h('div',{className:'ks-card-head',children:[
            h('input',{className:'ks-card-check',type:'checkbox',title:'选择用于批量预筛（仅界面态，不落盘）',checked:!!picked[r.id],onChange:ev=>setPicked({...picked,[r.id]:!!ev.target.checked})}),
            h('span',{className:'ks-card-icon',children:icon('findings',15)}),
            h('button',{className:'ks-card-main',onClick:()=>setOpen({...open,[i]:!open[i]}),children:r.title||r.id}),
            h('span',{className:'ks-strength-cell',children:[
              r.verification?h('span',{className:'ks-strength','data-level':strengthLevel(r.verification),title:'证据强度 '+strengthLevel(r.verification)+'/4（'+r.verification+'）：'+strengthHint(r.verification),children:[0,1,2,3].map(k=>h('i',{key:k,className:'ks-strength-dot'}))}):h('span',{className:'ks-muted',children:'—'}),
              r.verification?h('span',{className:'ks-strength-label',children:strengthLabel(r.verification)}):null,
            ]}),
            h('span',{className:'ks-level-wrap','data-tone':tone,children:[
              h('button',{type:'button',className:'ks-level ks-level-sev','data-tone':tone,'aria-haspopup':'listbox','aria-expanded':opened,title:'等级（初始取自自动评级，可下拉改档；仅界面态，不落盘）',onClick:()=>setLevelOpen({...levelOpen,[r.id]:!opened}),children:[curLevel,h('span',{className:'ks-level-caret','aria-hidden':'true',children:'▾'})]}),
              opened?h('span',{className:'ks-level-menu',role:'listbox',children:[viewMeta.placeholder,...viewMeta.levels].map(o=>h('button',{key:o,type:'button',role:'option','aria-selected':curLevel===o,className:'ks-level-opt'+(curLevel===o?' ks-level-opt-active':''),onClick:()=>setMark(r.id,o),children:o}))}):null,
            ]}),
          ]}),
          open[i]?renderFindingDetail({...r,shownLevel:selected[r.id]||r.severity||viewMeta.placeholder},copiedReq,setCopiedReq,reproTab,setReproTab,jumpToPath,jumpToAsset,resolveAsset):null,
        ]});
      }
      const renderAssetCard=(a,key,sub,opts)=>{
        const o=opts||{};
        const isOpen=!!open[key];
        const toggle=o.hasKids
          ?h('button',{type:'button',className:'ks-asset-toggle','aria-expanded':!!o.expanded,title:o.expanded?'收起子项':'展开子项',onClick:()=>setExpandedAssets({...expandedAssets,[a.value]:!o.expanded}),children:h('svg',{viewBox:'0 0 16 16',width:14,height:14,fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':'true',className:'ks-asset-chevron',children:h('path',{d:o.expanded?'M4 6l4 4 4-4':'M6 4l4 4-4 4'})})})
          :h('span',{});
        const leaf=!sub&&!o.hasKids;
        const ackKey='asset:'+a.value;
        const ack=copiedReq&&copiedReq[ackKey];
        const copyBtn=h('button',{type:'button',className:'ks-asset-copy',title:'复制资产名称',onClick:()=>{copyText(String(a.value||'')).then(ok=>{if(setCopiedReq) setCopiedReq({...(copiedReq||{}),[ackKey]:ok?'ok':'fail'})})},children:ack==='ok'?'已复制':(ack==='fail'?'复制失败':'复制')});
        const titleCell=h('div',{className:'ks-asset-title',children:[
          h('button',{className:'ks-card-main',onClick:()=>setOpen({...open,[key]:!isOpen}),children:[a.value,o.hasKids?h('span',{className:'ks-child-count',children:'子项 '+o.kids}):null]}),
          copyBtn,
        ]});
        const headKids=leaf?[h('span',{className:'ks-card-icon',children:icon('assets',15)}),titleCell,h('span',{className:'ks-type-badge',children:a.type||'其他'})]
          :[h('span',{className:'ks-card-icon',children:icon('assets',15)}),titleCell,h('span',{className:'ks-type-badge',children:a.type||'其他'}),toggle];
        return h('div',{className:'ks-card ks-card-assets'+(sub?' ks-card-sub':'')+(leaf?' ks-asset-leaf':'')+(assetFocus===a.value?' ks-asset-focus':''),key:sub?('sub:'+a.value):(a.value||key),children:[
          h('div',{className:'ks-card-head',children:headKids}),
          isOpen?renderAssetDetail(assetDetailOf(a.value,data,rows),jumpToPath,jumpToFinding):null,
        ]});
      };
      const kids=r._children||[];
      if(kids.length){
        const expanded=!!expandedAssets[r.value]||!!assetQuery.trim();
        return h('div',{className:'ks-asset-group',key:'g:'+(r.value||i),children:[
          renderAssetCard(r,i,false,{hasKids:true,kids:kids.length,expanded}),
          expanded?h('div',{className:'ks-asset-children',children:kids.map(c=>renderAssetCard(c,'sub:'+c.value,true))}):null,
        ]});
      }
      return renderAssetCard(r,i,false);
    };
    return h('div',{className:'ks-view',children:[
      returnTo&&returnTo.tab!==tab?h('div',{className:'ks-backrow',children:h('button',{type:'button',className:'ks-back-btn',onClick:()=>switchTab(returnTo.tab),children:'← 返回'+returnTo.label})}):null,
      h('div',{className:'ks-tabs',children:VIEWS.map(v=>h('button',{key:v.id,className:'ks-tab'+(v.id===tab?' ks-tab-active':''),onClick:()=>switchTab(v.id),children:[icon(v.id,14),v.label]}))}),
      h('div',{className:'ks-guide',children:[icon(tab,13),h('span',{className:'ks-note',children:GUIDES[tab]||''}),refreshBtn]}),
      mismatch?h('div',{className:'ks-notice',children:mismatchLabel}):null,
      data.stateIncomplete?h('div',{className:'ks-notice',children:'state.json 未完整读取，以下内容可能不完整。'}):null,
      tab==='findings'?h('div',{className:'ks-subtabs',children:[
        h('button',{type:'button',className:'ks-subtab'+(resultView==='list'?' ks-subtab-active':''),onClick:()=>setResultView('list'),children:'发现 '+findingsCount}),
        h('button',{type:'button',className:'ks-subtab'+(resultView==='needs'?' ks-subtab-active':''),onClick:()=>setResultView('needs'),children:'待处理 '+needsAll}),
      ]}):null,
      tab==='findings'&&resultView==='needs'?h('div',{className:'ks-filter-row',children:[
        chipRow(needsChips,needsFilter,v=>{setNeedsFilter(v);setNeedsPage(0)},'按类型筛选待处理项'),
        h('input',{className:'ks-search',type:'search',placeholder:'搜索待处理（标题 / 说明）',value:needsQuery,onChange:ev=>{setNeedsQuery(ev.target.value);setNeedsPage(0)}}),
      ]}):null,
      tab==='findings'&&resultView==='needs'?(
        needsTotal===0
          ? h('div',{className:'ks-empty',children:needsRows.length>0?'当前筛选条件下无待处理项':'当前没有待处理项'})
          : h('div',{className:'ks-list',children:needsShown.map(r=>h('div',{className:'ks-card ks-card-needs',key:r.id,children:[
              r.kind==='parked'
                ? h('button',{type:'button',className:'ks-needs-row',title:r.title+' — 重开条件：'+r.gate,onClick:()=>jumpToPath(r.pathId),children:[h('span',{className:'ks-needs-badge',children:'挂起'}),h('span',{className:'ks-needs-title',children:r.title}),h('span',{className:'ks-needs-gate',children:'重开条件：'+r.gate})]})
                : h('div',{className:'ks-needs-row',title:r.title+' — 等待：'+r.gate,children:[h('span',{className:'ks-needs-badge','data-kind':'pending',children:'待确认'}),h('span',{className:'ks-needs-title',children:r.title}),h('span',{className:'ks-needs-gate',children:'等待：'+r.gate})]}),
            ]}))})
      ):null,
      tab==='findings'&&resultView==='needs'&&needsTotal>0?h('div',{className:'ks-pager',children:[
        h('span',{className:'ks-pager-total',children:'共 '+needsTotal+' 条'}),
        h('label',{className:'ks-pager-size',children:['每页 ',h('select',{className:'ks-page-size',value:String(pageSize),onChange:ev=>{setPageSize(Number(ev.target.value));setPage(0);setNeedsPage(0);clearPicked();setPathFocus('')},children:(viewMeta.pageSizes||[10,20,50,100]).map(n=>h('option',{key:n,value:String(n),children:String(n)}))}),' 条']}),
        h('button',{disabled:safeNeedsPage===0,onClick:()=>{setFindingFocus('');setNeedsPage(safeNeedsPage-1)},children:'上一页'}),
        h('span',{children:(safeNeedsPage+1)+' / '+Math.max(1,Math.ceil(needsTotal/pageSize))}),
        h('button',{disabled:(safeNeedsPage+1)*pageSize>=needsTotal,onClick:()=>{setFindingFocus('');setNeedsPage(safeNeedsPage+1)},children:'下一页'}),
      ]}):null,
      tab==='findings'&&data.headersTruncated?h('div',{className:'ks-notice',children:'仅显示前 '+data.headersTruncated.read+' 个发现（共 '+data.headersTruncated.total+' 个）；其余未读取文件头。'+(data.assetsTruncated?' 资产列表可能不完整。':'')}):null,
      tab==='path'?h('div',{className:'ks-filter-row',children:[
        h('select',{value:pathFilter,onChange:ev=>{setPathFilter(ev.target.value);setPage(0);setPathFocus('');clearPicked()},children:PATH_FILTERS.map(o=>h('option',{key:o.value,value:o.value,children:o.label}))}),
        pathLegend(),
      ]}):null,
      tab==='assets'?h('div',{className:'ks-filter-row',children:[
        chipRow(assetChips,assetType,v=>{setAssetType(v);setPage(0);clearPicked()},'按资产类型筛选'),
        h('input',{className:'ks-search',type:'search',placeholder:'搜索资产',value:assetQuery,onChange:ev=>{setAssetQuery(ev.target.value);setPage(0);clearPicked()}}),
      ]}):null,
      tab==='findings'&&resultView==='list'?h('div',{className:'ks-filter-row',children:[
        chipRow(levelChips,level,v=>{setLevel(v);setPage(0);clearPicked()},'按等级筛选（初始自动评级，可人工改档；仅界面态，不落盘）'),
        h('input',{className:'ks-search',type:'search',placeholder:'搜索发现（标题 / 资产 / 编号）',value:findingQuery,onChange:ev=>{setFindingQuery(ev.target.value);setPage(0);clearPicked()}}),
      ]}):null,
      tab==='findings'&&resultView==='list'&&pickedCount>0?h('div',{className:'ks-batch',children:[
        h('span',{className:'ks-batch-count',children:'已选 '+pickedCount+' 条'}),
        h('span',{className:'ks-batch-label',children:'批量设为'}),
        h('select',{className:'ks-batch-select',value:batchLevel,onChange:ev=>setBatchLevel(ev.target.value),children:[h('option',{value:'',children:'请选择'}),h('option',{value:viewMeta.placeholder,children:viewMeta.placeholder}),...viewMeta.levels.map(l=>h('option',{key:l,value:l,children:l}))]}),
        h('button',{className:'ks-batch-btn',disabled:!batchLevel,onClick:applyBatch,children:'应用'}),
        h('button',{className:'ks-batch-btn',onClick:clearPicked,children:'清空选择'}),
      ]}):null,
      tab==='findings'&&resultView==='list'&&paged.rows.length>0?h('div',{className:'ks-col-head ks-col-head-findings',children:[
        h('input',{type:'checkbox',checked:allPagePicked,onChange:ev=>toggleAllPage(!!ev.target.checked),title:'全选本页'}),
        h('span',{}),h('span',{children:'发现'}),h('span',{children:'证据强度'}),h('span',{children:'等级'}),
      ]}):null,
      tab==='assets'&&paged.rows.length>0?h('div',{className:'ks-col-head ks-col-head-assets',children:[h('span',{}),h('span',{children:'资产'}),h('span',{children:'类型'}),h('span',{})]}):null,
      // Two distinct empty states: rows filtered out by the level pre-screen
      // vs. genuinely no findings derived. The old code showed the same text
      // for both, which hid the level-filter case (CC review 2026-12-17 §3).
      tab==='findings'&&resultView==='list'&&paged.rows.length===0?h('div',{className:'ks-empty',children:[h('div',{className:'ks-empty-title',children:rows.length>0?'当前筛选条件下无结果':'本次没有达到发现门槛的结论'}),h('div',{className:'ks-empty-hint',children:rows.length>0?'请调整筛选或搜索关键词':'疑点留在 notes/ 与推理路径中'})]}):null,
      tab==='assets'&&paged.rows.length===0?h('div',{className:'ks-empty',children:[h('div',{className:'ks-empty-title',children:assets.length>0?'没有匹配的资产':'本会话尚未记录资产'}),h('div',{className:'ks-empty-hint',children:assets.length>0?'请调整搜索或类型筛选':'资产来自 state.json 的 targets / scope.hosts 与 finding 头部的 asset'})]}):null,
      tab==='path'?(
        paged.rows.length===0
          ? h('div',{className:'ks-empty',children:[h('div',{className:'ks-empty-title',children:nodes.length>0?'当前筛选条件下无路径':'本次会话尚未形成推理路径'}),h('div',{className:'ks-empty-hint',children:nodes.length>0?'请调整状态筛选':'推理路径由 Kaleidosec 在决策时写入 state.paths；例如一条假设的提出、验证或放弃'})]})
          : h('div',{className:'ks-timeline',children:paged.rows.map((r,i)=>h('div',{className:'ks-timeline-item'+(pathFocus===r.id?' ks-path-focus':''),key:r.id||i,children:[
              h('div',{className:'ks-timeline-rail',children:h('span',{className:'ks-timeline-node','data-tone':statusTone(r.status),children:String(i+1)})}),
              h('div',{className:'ks-timeline-body',children:[
                h('button',{className:'ks-timeline-title',onClick:()=>setOpen({...open,[r.id||i]:!open[r.id||i]}),children:[
                  h('span',{className:'ks-timeline-heading',children:r.title||r.id}),
                  r.status?h('span',{className:'ks-badge',children:statusLabel(r.status)}):null,
                  h('span',{className:'ks-chevron',children:open[r.id||i]?'▾':'▸'}),
                ]}),
                open[r.id||i]?renderPathDetail(r):null,
              ]}),
            ]}))})
      ):null,
      (tab==='assets'||(tab==='findings'&&resultView==='list'))?h('div',{className:'ks-list',children:paged.rows.map(renderCard)}):null,
      viewMeta.paginate.includes(tab)&&paged.total>0&&!(tab==='findings'&&resultView==='needs')?h('div',{className:'ks-pager',children:[
        h('span',{className:'ks-pager-total',children:'共 '+paged.total+' 条'}),
        h('label',{className:'ks-pager-size',children:['每页 ',h('select',{className:'ks-page-size',value:String(pageSize),onChange:ev=>{setPageSize(Number(ev.target.value));setPage(0);clearPicked();setPathFocus('')},children:(viewMeta.pageSizes||[10,20,50,100]).map(n=>h('option',{key:n,value:String(n),children:String(n)}))}),' 条']}),
        h('button',{disabled:paged.page===0,onClick:()=>{setPathFocus('');goPage(paged.page-1)},children:'上一页'}),
        h('span',{children:(paged.page+1)+' / '+Math.max(1,Math.ceil(paged.total/pageSize))}),
        h('button',{disabled:(paged.page+1)*pageSize>=paged.total,onClick:()=>{setPathFocus('');goPage(paged.page+1)},children:'下一页'}),
      ]}):null,
      tab==='report'?h('div',{className:'ks-empty',children:'报告生成将在后续版本提供'}):null,
    ]});
  };
  ctx.slots.inject('conversation.view',()=>{
    // Register unconditionally; conversation.view is a session-scoped slot and
    // the row must exist before a preset is selected. The Panel itself gates on
    // the current main-view session's projected preset each time it renders.
    return ctx.slots.register({name:'conversation.view',id:'kaleidosec',order:30,label:()=>'Kaleidosec'},Panel);
  });
}
const inject=['sessions','slots','locale','remote','remote.workspaceFiles'];
const name='kaleidosec-dsh';
`
writeFileSync('lib/client.js', factory.replace('Object.assign(exports,{apply,inject,name});', apply + '\nObject.assign(exports,{apply,inject,name});'), 'utf8')
console.log('built lib/client.js', Buffer.byteLength(readFileSync('lib/client.js')) + ' bytes')
