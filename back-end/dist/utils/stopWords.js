"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOP_WORDS = void 0;
/** Function words and general work verbs that say nothing specific about a job. */
exports.STOP_WORDS = new Set(`
  the a an and or but in on at to for of with by from as is was are were been be have has had do does did
  will would could should may might shall can it its this that these those i me my we our you your he she him
  her they them their what which who whom when where why how all each every both few more most other some
  such no not only own same so than too very just about above after again against below between during
  further here there once then also into up out off over under new now well back even still way much take
  come make like get go know see use find give tell work call try ask seem feel leave put mean keep let begin
  show hear play run move live believe hold bring happen write provide sit stand lose pay meet include
  continue set learn change lead understand watch follow stop create speak read allow add grow open walk win
  teach offer remember consider appear buy serve die send build stay fall cut reach remain suggest raise pass
  sell require report decide pull apply develop manage produce design engineer implement analyze optimize
  deploy configure integrate maintain monitor troubleshoot collaborate coordinate prioritize evaluate assess
  architect refactor debug test validate document mentor coach review approve negotiate present demonstrate
  exhibit display utilize leverage harness facilitate orchestrate spearhead champion drive execute deliver
  achieve attain accomplish establish formulate synthesize consolidate streamline enhance strengthen identify
  determine specify define characterize classify categorize diagnose resolve mitigate eliminate prevent
  detect track measure quantify calculate estimate predict forecast plan organize schedule delegate supervise
  oversee administer operate perform conduct fulfill complete ensure guarantee confirm verify certify
  authorize enable empower support assist help contribute participate communicate articulate express convey
  explain describe summarize outline detail elaborate clarify compare contrast relate connect link associate
  affiliate partner ally allied cooperate sync synchronize harmonize merge combine unify aggregate accumulate
  collect gather assemble compile generate manufacture fabricate craft form shape mold cast forge weld join
  attach bind tie fasten secure lock seal close shut halt pause wait delay defer postpone reschedule
  rearrange reorganize restructure reform revise update refresh renew restore repair fix mend heal cure solve
  settle choose select pick opt prefer favor accept agree consent concur align match correspond collaborated
  cooperated coordinated synced synchronized harmonized merged combined unified consolidated collected
  gathered assembled compiled generated produced created built constructed designed planned organized
  arranged ordered sequenced ranked prioritized scheduled managed handled dealt coped navigated steered
  guided directed led headed commanded controlled governed ruled administered operated oversaw supervised
  monitored watched observed tracked measured assessed evaluated analyzed examined inspected reviewed audited
  checked verified validated confirmed certified approved authorized endorsed supported backed sponsored
  funded financed invested allocated assigned delegated distributed shared divided split separated
  partitioned segmented broken down decomposed dismantled unpacked extracted pulled removed deleted erased
  cleared cleaned purged pruned trimmed reduced decreased lowered dropped declined fell shrank contracted
  compressed compacted condensed concentrated focused narrowed refined improved enhanced boosted elevated
  upgraded advanced progressed proceeded continued persisted persevered endured sustained maintained kept
  held retained preserved conserved protected saved stored archived recorded logged noted marked tagged
  labeled categorized classified sorted manufactured fabricated crafted made formed shaped molded forged
  welded joined connected linked attached bound tied fastened secured locked sealed closed stopped halted
  paused waited delayed deferred postponed rescheduled rearranged reorganized restructured reformed revised
  updated refreshed renewed restored repaired fixed mended healed cured resolved solved settled determined
  decided chose selected picked opted preferred favored accepted agreed consented concurred aligned matched
  corresponded related associated affiliated partnered integrated aggregated accumulated
`.trim().split(/\s+/));
