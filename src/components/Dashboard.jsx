import { Fragment, useState, useMemo, useEffect } from 'react'
import { liveDaysRemainingForPendingCase } from '../pendingSlaUtils.js'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, ReferenceLine, Legend,
  AreaChart, Area, LabelList, ComposedChart, Treemap,
} from 'recharts'

// ── Palette ──────────────────────────────────────────────────────
const NAVY    = '#0f2145'
const BLUE1   = '#1e3a8a'
const BLUE2   = '#355bff'
const BLUE3   = '#6b8fff'
const ORANGE1 = '#e8601c'
const ORANGE2 = '#f97316'
const ORANGE3 = '#fb923c'
const GREEN   = '#059669'
const RED     = '#dc2626'
const RED_LINE = '#c81e1e'
const RED_LABEL = '#991b1b'
const MUTED   = '#4f6388'

/** SVG text: dark fill + white stroke so red labels stay readable on any background */
const chartLabelStroke = { paintOrder: 'stroke fill', stroke: '#ffffff', strokeWidth: 3 }

const PII_COLORS = [NAVY, BLUE1, BLUE2, BLUE3, '#4f83f5', '#7b94ff', '#93a8f5', '#b0c4f7']

// ── Dummy datasets ───────────────────────────────────────────────

// 6-month corpus (Nov 2025 – Apr 2026) — reconciles to 845 docs / 54,925 pages
const BASE_MONTHLY_VOLUME = [
  { month: 'Nov', docs: 110, pages: 6800 },
  { month: 'Dec', docs: 125, pages: 7800 },
  { month: 'Jan', docs: 138, pages: 8950 },
  { month: 'Feb', docs: 145, pages: 9400 },
  { month: 'Mar', docs: 158, pages: 10300 },
  { month: 'Apr', docs: 169, pages: 11675 },
]

const BASE_CHANNEL_SPLIT = [
  { name: 'Email',  value: 558, color: BLUE2   },
  { name: 'Online', value: 287, color: ORANGE1 },
]

const BASE_REQUESTOR_SPLIT = [
  { name: 'Customer', value: 540, color: NAVY  },
  { name: 'CMC',      value: 305, color: BLUE2 },
]

const BASE_DOCTYPE_SPLIT = [
  { name: 'Email',          value: 280, color: BLUE2   },
  { name: 'Hire Purchase',  value: 195, color: NAVY    },
  { name: 'Agent Notes',    value: 165, color: ORANGE1 },
  { name: 'Govt ID',        value: 120, color: ORANGE3 },
  { name: 'US Tax',         value:  85, color: BLUE3   },
]

const BASE_SLA_MONTHLY = [
  { month: 'Nov', hit: 102, missed: 8 },
  { month: 'Dec', hit: 117, missed: 8 },
  { month: 'Jan', hit: 130, missed: 8 },
  { month: 'Feb', hit: 137, missed: 8 },
  { month: 'Mar', hit: 150, missed: 8 },
  { month: 'Apr', hit: 161, missed: 8 },
]

const BASE_FAILURES_MONTHLY = [
  { month: 'Nov', docs: 110, failures: 2 },
  { month: 'Dec', docs: 125, failures: 2 },
  { month: 'Jan', docs: 138, failures: 2 },
  { month: 'Feb', docs: 145, failures: 2 },
  { month: 'Mar', docs: 158, failures: 2 },
  { month: 'Apr', docs: 169, failures: 2 },
]

const BASE_MONTHLY_TIME = [
  { month: 'Nov', docs: 110, avgSec: 14.5, totalSec: 1595 },
  { month: 'Dec', docs: 125, avgSec: 14.7, totalSec: 1838 },
  { month: 'Jan', docs: 138, avgSec: 14.9, totalSec: 2056 },
  { month: 'Feb', docs: 145, avgSec: 15.0, totalSec: 2175 },
  { month: 'Mar', docs: 158, avgSec: 15.1, totalSec: 2386 },
  { month: 'Apr', docs: 169, avgSec: 15.2, totalSec: 2569 },
]

const BASE_MONTHLY_TOKENS = [
  { month: 'Nov', input: 89_400_000, output: 32_200_000 },
  { month: 'Dec', input: 101_600_000, output: 36_600_000 },
  { month: 'Jan', input: 112_000_000, output: 40_300_000 },
  { month: 'Feb', input: 118_100_000, output: 42_500_000 },
  { month: 'Mar', input: 128_400_000, output: 46_200_000 },
  { month: 'Apr', input: 137_000_000, output: 49_400_000 },
]

const PAGES_PER_PENDING_DOC = [42, 78, 56, 91, 38, 65, 102, 47, 73, 58]
const PENDING_DOC_TYPE_BY_HASH = ['Email', 'Hire Purchase', 'Agent Notes', 'Govt ID', 'US Tax']

// Pages-per-doc distribution across 845 docs (30–100 pages each)
const BASE_PAGES_DIST = [
  { bucket: '30–40',  count: 178 },
  { bucket: '40–60',  count: 312 },
  { bucket: '60–80',  count: 248 },
  { bucket: '80–100', count: 107 },
]

// PII categories — ~36k total redactions over 6 months
const BASE_PII = [
  { name: 'Third Party Name', count: 9100 },
  { name: 'Account No.',      count: 7600 },
  { name: 'Address',          count: 5800 },
  { name: 'Relationship',     count: 4400 },
  { name: 'Contact Details',  count: 3600 },
  { name: 'Name',             count: 2800 },
  { name: 'DOB',              count: 2200 },
  { name: 'Other',            count: 1600 },
]

const DOC_TYPE_DIST = [
  { name: 'Hire Purchase', value: 42, color: NAVY    },
  { name: 'Email',         value: 28, color: BLUE2   },
  { name: 'Agent Notes',   value: 18, color: ORANGE1 },
  { name: 'Gov ID',        value:  7, color: ORANGE3 },
  { name: 'Other',         value:  5, color: BLUE3   },
]

const BASE_REDACT_BY_TYPE = [
  { type: 'Hire Purchase', redacted: 68, kept: 32 },
  { type: 'Email',         redacted: 42, kept: 58 },
  { type: 'Agent Notes',   redacted: 55, kept: 45 },
  { type: 'Gov ID',        redacted: 82, kept: 18 },
  { type: 'US Tax',        redacted: 74, kept: 26 },
]

// Confidence-score distribution across all decisions
const BASE_CONF_DIST = [
  { bucket: '0–50%',   count: 1600  },
  { bucket: '50–70%',  count: 3600  },
  { bucket: '70–85%',  count: 8400  },
  { bucket: '85–100%', count: 22000 },
]

// 6-month tokens — gpt-5.4 ($2.50/M input, $15.00/M output)
// Per page: ~12.5k input + ~4.5k output = ~17k total. 54,925 pages → 686.5M / 247.2M / 933.7M
const BASE_TOKENS = { input_tokens: 686_500_000, output_tokens: 247_200_000, total_tokens: 933_700_000 }

// F1 trend — climbing from 87% (4 months ago) to 93% (now); stayed above the 80% threshold
const F1_TREND = [
  { date: 'Dec',    f1: 87 }, { date: 'Jan',    f1: 88 }, { date: 'Feb',    f1: 89 },
  { date: 'Mar',    f1: 90 }, { date: '15 Apr', f1: 91 }, { date: '25 Apr', f1: 92 },
  { date: '30 Apr', f1: 93 },
]

// Override rate per PII category — Relationship/T-P-Name are hardest, simple types easiest
const OVERRIDE_BY_PII = [
  { category: 'Relationship',     rate: 14 },
  { category: 'Third Party Name', rate: 11 },
  { category: 'Contact Details',  rate:  8 },
  { category: 'Address',          rate:  5 },
  { category: 'Name',             rate:  3 },
]

// Review time per page — Sarah is the agent doing self-reviews; others are QA reviewers
const REVIEW_TIME_AGENTS = [
  { agent: 'Sarah M.',  mins: 0.7 },
  { agent: 'Maria L.',  mins: 0.9 },
  { agent: 'James C.',  mins: 1.1 },
  { agent: 'Priya S.',  mins: 0.8 },
]

// Accept rate (LLM decisions accepted by reviewers) — high, ~90–95%
const BASE_ACCEPT_TREND = [
  { date: '17 Apr', rate: 90 }, { date: '18 Apr', rate: 92 }, { date: '22 Apr', rate: 91 },
  { date: '23 Apr', rate: 93 }, { date: '24 Apr', rate: 92 }, { date: '25 Apr', rate: 94 },
  { date: '28 Apr', rate: 91 }, { date: '29 Apr', rate: 93 }, { date: '30 Apr', rate: 94 },
]

// Daily review decisions (HIL) — ~38 decisions/day, ~92% accept rate
const BASE_REVIEW_DAILY = [
  { date: '17 Apr', accepted: 32, rejected: 4, pending: 2 },
  { date: '18 Apr', accepted: 41, rejected: 5, pending: 1 },
  { date: '22 Apr', accepted: 48, rejected: 6, pending: 3 },
  { date: '23 Apr', accepted: 36, rejected: 4, pending: 0 },
  { date: '24 Apr', accepted: 52, rejected: 7, pending: 2 },
  { date: '25 Apr', accepted: 44, rejected: 5, pending: 1 },
  { date: '28 Apr', accepted: 56, rejected: 8, pending: 4 },
  { date: '29 Apr', accepted: 30, rejected: 3, pending: 1 },
  { date: '30 Apr', accepted: 47, rejected: 6, pending: 2 },
]

// Override % by LLM confidence bucket — strong inverse correlation
const BASE_CONF_OVERRIDE = [
  { bucket: '0–50%',   override: 42 },
  { bucket: '50–70%',  override: 22 },
  { bucket: '70–85%',  override: 9  },
  { bucket: '85–100%', override: 2  },
]

// Agent workload — Sarah self-reviews 85 cases (53%); QA reviewers split the other 76
const AGENT_WORKLOAD = [
  { name: 'Sarah M.',     value: 53, color: BLUE2   },
  { name: 'Maria L. (QA)', value: 14, color: NAVY    },
  { name: 'James C. (QA)', value: 12, color: ORANGE1 },
  { name: 'Priya S. (QA)', value: 11, color: BLUE3   },
  { name: 'Other QA',      value: 10, color: ORANGE3 },
]

const QA_BASE = {
  cases: 161,
  tp: 4900,
  fp: 430,
  fn: 300,
  tn: 34200,
}
const QA_TOTAL_FIELDS = QA_BASE.tp + QA_BASE.fp + QA_BASE.fn + QA_BASE.tn
const QA_ACCEPTED_FIELDS = QA_BASE.tp + QA_BASE.tn
const QA_REJECTED_FIELDS = QA_BASE.fp + QA_BASE.fn
const QA_LLM_FLAGGED_TOTAL = QA_BASE.tp + QA_BASE.fp
const FP_TOTAL = QA_BASE.fp
const FN_TOTAL = QA_BASE.fn
const F1_THRESHOLD = 80
const AGENT_POOL = ['Sarah M.', 'Maria L.', 'James C.', 'Priya S.']

const FP_BY_PII = [
  { category: 'Relationship', value: 130, color: ORANGE1 },
  { category: 'Third Party Name', value: 108, color: ORANGE2 },
  { category: 'Contact Details', value: 75, color: ORANGE3 },
  { category: 'Address', value: 50, color: BLUE2 },
  { category: 'Name', value: 42, color: BLUE3 },
  { category: 'DOB', value: 25, color: NAVY },
]

const FP_BY_CONFIDENCE = [
  { bucket: '0–50%', total: 320, fp: 96 },
  { bucket: '50–70%', total: 720, fp: 158 },
  { bucket: '70–85%', total: 1680, fp: 118 },
  { bucket: '85–100%', total: 2610, fp: 58 },
]

const FN_BY_PII = [
  { category: 'Relationship', value: 88, color: RED },
  { category: 'Third Party Name', value: 72, color: ORANGE1 },
  { category: 'Contact Details', value: 52, color: ORANGE2 },
  { category: 'Address', value: 38, color: ORANGE3 },
  { category: 'Name', value: 28, color: BLUE2 },
  { category: 'DOB', value: 22, color: BLUE3 },
]

const FN_BY_CONFIDENCE = [
  { bucket: '0–50%', fn: 168 },
  { bucket: '50–70%', fn: 84 },
  { bucket: '70–85%', fn: 36 },
  { bucket: '85–100%', fn: 12 },
]

const F1_DRIFT_MONTHLY = [
  { month: 'Nov', f1: 86 },
  { month: 'Dec', f1: 87 },
  { month: 'Jan', f1: 88 },
  { month: 'Feb', f1: 90 },
  { month: 'Mar', f1: 91 },
  { month: 'Apr', f1: 93 },
]

// ── Tabs ─────────────────────────────────────────────────────────
const AUTO_TABS = [
  { id: 'operations',    label: 'Operations Metrics' },
  { id: 'redactions',    label: 'Redaction Metrics'  },
  { id: 'qa-validation', label: 'QA-VALIDATION'      },
]
const HIL_TABS = [
  { id: 'quality',       label: 'Quality & Review'   },
  { id: 'operations',    label: 'Operations Metrics' },
  { id: 'redactions',    label: 'Redaction Metrics'  },
  { id: 'qa-validation', label: 'QA-VALIDATION'      },
]

// HIL is a strict subset of Auto.
// Auto: ~845 docs over 6 months.
// HIL:  ~85 manual-review + ~76 QA-sampled = ~161 docs (≈ 19% of Auto).
const HIL_RATIO = 0.19

// ── Helpers ──────────────────────────────────────────────────────
const scaleN = (n, m) => Math.max(0, Math.round(n * m))
const scaleF = (n, m) => parseFloat((n * m).toFixed(2))

const DASH_UK_MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }

const parseUKDateStr = (s) => {
  if (!s) return new Date()
  const [d, m, y] = String(s).split(' ')
  return new Date(parseInt(y, 10), DASH_UK_MONTHS[m] ?? 0, parseInt(d, 10))
}

const formatHms = (sec) => {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const mi = Math.floor((s % 3600) / 60)
  const r = s % 60
  return `${h}h ${mi}m ${r}s`
}

const formatDurShort = (sec) => {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.round(s / 60)} m`
  return formatHms(s)
}

const fmtPctRaw = (raw, denom) => {
  if (!denom) return `0.0% (${Number(raw || 0).toLocaleString()})`
  return `${((raw / denom) * 100).toFixed(1)}% (${Number(raw || 0).toLocaleString()})`
}

const fmtTime = (sec) => {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  return `${m}m ${s % 60}s`
}

const pieValueLabel = ({ value, percent }) => {
  const count = Number(value ?? 0).toLocaleString()
  const pct = ((Number(percent) || 0) * 100).toFixed(1)
  return `${count} (${pct}%)`
}
const pieRawValueLabel = ({ value }) => `${Number(value ?? 0).toLocaleString()}%`

const assignAgent = (idx) => {
  if (idx < 85) return AGENT_POOL[0]
  if (idx < 115) return AGENT_POOL[1]
  if (idx < 139) return AGENT_POOL[2]
  return AGENT_POOL[3]
}

const formatCaseDate = (d) => `${String(d.getDate()).padStart(2, '0')} ${d.toLocaleString('en-US', { month: 'short' })} ${d.getFullYear()}`

const generateAgentWorkload = () => {
  const N = 161
  const TARGET_TOTAL = QA_TOTAL_FIELDS
  const TARGET_ACCEPTED = QA_ACCEPTED_FIELDS
  const TARGET_REJECTED = QA_REJECTED_FIELDS
  const TARGET_LLM_FLAGGED = QA_LLM_FLAGGED_TOTAL
  const rows = []

  for (let i = 0; i < N; i += 1) {
    const wave = Math.round(80 * Math.sin(i * 0.37))
    const jitter = ((i * 13 + 7) % 41) - 20
    const date = new Date(2026, 3, 30 - i)
    rows.push({
      idx: i,
      caseId: `DSAR-2026-${String(835 - i).padStart(3, '0')}`,
      caseDate: formatCaseDate(date),
      agent: assignAgent(i),
      total: Math.max(80, 247 + wave + jitter),
    })
  }

  const sumT = rows.reduce((s, r) => s + r.total, 0)
  const ratio = TARGET_TOTAL / sumT
  rows.forEach((r) => { r.total = Math.round(r.total * ratio) })
  rows[0].total += TARGET_TOTAL - rows.reduce((s, r) => s + r.total, 0)

  rows.forEach((r, i) => {
    const base = 0.010 + 0.012 * (Math.sin(i * 0.91) * 0.5 + 0.5)
    const heavy = i % 5 === 0 ? 0.008 : 0
    r.rejected = Math.min(r.total, Math.round(r.total * (base + heavy)))
    r.accepted = r.total - r.rejected
  })

  const sumR = rows.reduce((s, r) => s + r.rejected, 0)
  const rejRatio = TARGET_REJECTED / sumR
  rows.forEach((r) => {
    r.rejected = Math.min(r.total, Math.round(r.rejected * rejRatio))
    r.accepted = r.total - r.rejected
  })
  rows[0].rejected = Math.max(0, rows[0].rejected + (TARGET_REJECTED - rows.reduce((s, r) => s + r.rejected, 0)))
  rows[0].accepted = rows[0].total - rows[0].rejected

  rows.forEach((r) => {
    r.llmFlagged = Math.round((r.total * TARGET_LLM_FLAGGED) / TARGET_TOTAL)
  })
  rows[0].llmFlagged += TARGET_LLM_FLAGGED - rows.reduce((s, r) => s + r.llmFlagged, 0)

  const agentMult = {
    'Sarah M.': 0.85,
    'Maria L.': 1.10,
    'James C.': 1.30,
    'Priya S.': 0.95,
  }
  rows.forEach((r) => {
    r.processSec = Math.round(r.llmFlagged * 8.4 * (agentMult[r.agent] ?? 1))
  })

  const acceptedFix = TARGET_ACCEPTED - rows.reduce((s, r) => s + r.accepted, 0)
  rows[0].accepted += acceptedFix
  rows[0].rejected = rows[0].total - rows[0].accepted
  return rows
}

const parseProcessingMin = (t) => {
  if (!t || typeof t !== 'string') return 0
  const v = parseFloat(t)
  return Number.isFinite(v) ? v : 0
}

/** QA-VALIDATION layout driven by Inbox → Completed cases (totals + scaled distributions). */
const buildManualReviewModel = (completedCases) => {
  const rows = Array.isArray(completedCases) ? completedCases : []
  const n = rows.length
  const mrTotalFields = rows.reduce((s, c) => s + (Number(c.totalFields) || 0), 0)
  const mrTotalRedaction = rows.reduce((s, c) => s + (typeof c.totalFieldsRedaction === 'number' ? c.totalFieldsRedaction : 0), 0)
  const avgProcMin = n ? rows.reduce((s, c) => s + parseProcessingMin(c.processingTime), 0) / n : 0

  let T = mrTotalFields
  if (n > 0 && T === 0) T = n * 220

  let tp = 0
  let fp = 0
  let fn = 0
  let tn = 0
  if (T > 0) {
    tp = Math.round((T * QA_BASE.tp) / QA_TOTAL_FIELDS)
    fp = Math.round((T * QA_BASE.fp) / QA_TOTAL_FIELDS)
    fn = Math.round((T * QA_BASE.fn) / QA_TOTAL_FIELDS)
    tn = T - tp - fp - fn
    if (tn < 0) {
      tn = 0
      const over = tp + fp + fn - T
      tp = Math.max(0, tp - Math.floor(over / 2))
      fp = Math.max(0, fp - Math.max(0, over - Math.floor(over / 2)))
    }
  }

  const totalDecisions = tp + fp + fn + tn
  const acceptedFields = tp + tn
  const rejectedFields = fp + fn
  const llmFlagged = tp + fp

  const qaPrecision = tp + fp > 0 ? Math.round((tp / (tp + fp)) * 100) : 0
  const qaRecall = tp + fn > 0 ? Math.round((tp / (tp + fn)) * 100) : 0
  const qaF1 = qaPrecision + qaRecall > 0 ? Math.round((2 * qaPrecision * qaRecall) / (qaPrecision + qaRecall)) : 0
  const qaAcceptRate = totalDecisions > 0 ? Math.round((acceptedFields / totalDecisions) * 100) : 0
  const qaOverrideRate = totalDecisions > 0 ? Math.round((rejectedFields / totalDecisions) * 100) : 0
  const qaAgreePct = qaAcceptRate
  const qaDisagreePct = qaOverrideRate

  let fpByPii = FP_BY_PII.map((row) => ({ ...row, value: FP_TOTAL > 0 && fp > 0 ? Math.max(0, Math.round((row.value * fp) / FP_TOTAL)) : 0 }))
  let sfp = fpByPii.reduce((a, r) => a + r.value, 0)
  if (fpByPii.length && sfp !== fp) fpByPii = fpByPii.map((r, i) => (i === 0 ? { ...r, value: Math.max(0, r.value + (fp - sfp)) } : r))

  let fnByPii = FN_BY_PII.map((row) => ({ ...row, value: FN_TOTAL > 0 && fn > 0 ? Math.max(0, Math.round((row.value * fn) / FN_TOTAL)) : 0 }))
  let sfn = fnByPii.reduce((a, r) => a + r.value, 0)
  if (fnByPii.length && sfn !== fn) fnByPii = fnByPii.map((r, i) => (i === 0 ? { ...r, value: Math.max(0, r.value + (fn - sfn)) } : r))

  const qaLlm = QA_LLM_FLAGGED_TOTAL
  const tplFpSum = FP_BY_CONFIDENCE.reduce((s, d) => s + d.fp, 0)
  let fpBuckets = FP_BY_CONFIDENCE.map((d) => {
    const total = qaLlm > 0 && llmFlagged > 0 ? Math.max(0, Math.round((d.total * llmFlagged) / qaLlm)) : 0
    const fpPart = tplFpSum > 0 && fp > 0 ? Math.round((d.fp * fp) / tplFpSum) : 0
    return { bucket: d.bucket, total, fp: Math.min(fpPart, total) }
  })
  fpBuckets = fpBuckets.map((b) => ({ ...b, fp: Math.min(b.fp, b.total) }))
  let dfp = fp - fpBuckets.reduce((s, b) => s + b.fp, 0)
  for (let k = 0; k < 40 && dfp !== 0; k++) {
    const i = fpBuckets.length - 1 - (k % fpBuckets.length)
    if (dfp > 0) {
      const room = fpBuckets[i].total - fpBuckets[i].fp
      const add = Math.min(dfp, room)
      fpBuckets[i] = { ...fpBuckets[i], fp: fpBuckets[i].fp + add }
    } else {
      const sub = Math.min(-dfp, fpBuckets[i].fp)
      fpBuckets[i] = { ...fpBuckets[i], fp: fpBuckets[i].fp - sub }
    }
    dfp = fp - fpBuckets.reduce((s, b) => s + b.fp, 0)
  }

  const fpConfidenceData = fpBuckets.map((b) => ({
    ...b,
    fpRate: b.total > 0 ? +((b.fp / b.total) * 100).toFixed(1) : 0,
    fpLabel: fmtPctRaw(b.fp, Math.max(1, b.total)),
  }))

  const tplFnSum = FN_BY_CONFIDENCE.reduce((s, d) => s + d.fn, 0)
  let fnBuckets = FN_BY_CONFIDENCE.map((d, i) => ({
    bucket: d.bucket,
    fn: tplFnSum > 0 && fn > 0 ? Math.round((d.fn * fn) / tplFnSum) : 0,
  }))
  let dfn = fn - fnBuckets.reduce((s, b) => s + b.fn, 0)
  if (fnBuckets.length) fnBuckets[0] = { ...fnBuckets[0], fn: Math.max(0, fnBuckets[0].fn + dfn) }

  const denomPct = Math.max(1, totalDecisions)
  const fnConfidenceData = fnBuckets.map((b) => ({
    ...b,
    fnLabel: fmtPctRaw(b.fn, denomPct),
  }))

  const f1DriftMonthly = F1_DRIFT_MONTHLY.map((row) => ({
    month: row.month,
    f1: Math.min(99, Math.max(75, Math.round(qaF1 + row.f1 - 90))),
  }))

  const accRatio = totalDecisions > 0 ? acceptedFields / totalDecisions : 0
  const workloadRows = rows.map((c) => {
    const tf = Number(c.totalFields) || 0
    const accepted = totalDecisions > 0 ? Math.round(tf * accRatio) : 0
    const rejected = Math.max(0, tf - accepted)
    const procMin = parseProcessingMin(c.processingTime)
    const processSec = Math.round(procMin * 60)
    const agent = (c.reviewedBy && String(c.reviewedBy).trim()) || (c.qaTeam && String(c.qaTeam).trim()) || '—'
    return {
      caseId: c.id,
      caseDate: c.completedDate || '—',
      agent,
      processSec,
      total: tf,
      accepted,
      rejected,
    }
  })

  return {
    n,
    tp,
    fp,
    fn,
    tn,
    totalDecisions,
    acceptedFields,
    rejectedFields,
    llmFlagged,
    mrTotalRedaction,
    avgProcMin,
    qaPrecision,
    qaRecall,
    qaF1,
    qaAcceptRate,
    qaOverrideRate,
    qaAgreePct,
    qaDisagreePct,
    fpByPii,
    fnByPii,
    fpConfidenceData,
    fnConfidenceData,
    f1DriftMonthly,
    workloadRows,
  }
}

const formatTokensM = (n) => `${(n / 1_000_000).toFixed(1)} M`

const formatTokensAxisM = (n) => `${(n / 1_000_000).toFixed(0)}M`

const normalizeMonthlyVolume = (rows, targetDocs, targetPages) => {
  const scaled = rows.map((r) => ({ ...r }))
  const ds = scaled.reduce((a, r) => a + r.docs, 0)
  const ps = scaled.reduce((a, r) => a + r.pages, 0)
  let out = scaled.map((r) => ({
    month: r.month,
    docs: ds ? Math.max(0, Math.round((r.docs / ds) * targetDocs)) : 0,
    pages: ps ? Math.max(0, Math.round((r.pages / ps) * targetPages)) : 0,
  }))
  if (out.length) {
    out[out.length - 1].docs += targetDocs - out.reduce((a, r) => a + r.docs, 0)
    out[out.length - 1].pages += targetPages - out.reduce((a, r) => a + r.pages, 0)
  }
  return out
}

const normalizeSplitToTotal = (rows, targetTotal, volMult) => {
  const scaled = rows.map((r) => ({ ...r, value: scaleN(r.value, volMult) }))
  const s = scaled.reduce((a, r) => a + r.value, 0)
  if (!s || !targetTotal) return scaled.map((r) => ({ ...r, value: 0 }))
  let out = scaled.map((r) => ({ ...r, value: Math.max(0, Math.round((r.value / s) * targetTotal)) }))
  out[out.length - 1].value += targetTotal - out.reduce((a, r) => a + r.value, 0)
  return out
}

/** Same band labels for inbox-style day counts (used for SLA days remaining). */
const bucketPendingAge = (days) => {
  if (days < 1) return '<1d'
  if (days < 3) return '1–3d'
  if (days < 7) return '3–7d'
  if (days < 14) return '7–14d'
  return '>14d'
}

// ── Sub-components ───────────────────────────────────────────────
const KPICard = ({ label, value, trend, accent = 'blue' }) => {
  const n = typeof trend === 'number' ? trend : null
  const up = n !== null && n > 0
  const down = n !== null && n < 0
  const trendTone = up ? 'dash-trend-good' : down ? 'dash-trend-bad' : 'dash-trend-neutral'
  const arrow = n === null ? '' : up ? '↑' : down ? '↓' : '→'
  return (
    <div className={`dash-kpi-card dash-kpi-${accent}`}>
      <span className="dash-kpi-label">{label}</span>
      <strong className="dash-kpi-value">{value}</strong>
      {n !== null && (
        <span className={`dash-kpi-trend ${trendTone}`}>
          {arrow} {Math.abs(n)}% w/w
        </span>
      )}
    </div>
  )
}

const ChartCard = ({ title, children, className = '', style }) => (
  <div className={`dash-chart-card ${className}`} style={style}>
    {title && <p className="dash-chart-title">{title}</p>}
    <div className="dash-chart-body">{children}</div>
  </div>
)

const SectionLabel = ({ children, className = '' }) => (
  <div className={`dash-section-label ${className}`.trim()}>{children}</div>
)

const Tip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div className="dash-tooltip">
      {label && <p className="dash-tooltip-label">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color ?? '#93c5fd', margin: '2px 0' }}>
          {p.name}: <strong style={{ color: '#fff' }}>{typeof p.value === 'number' ? p.value % 1 === 0 ? p.value : p.value.toFixed(1) : p.value}</strong>
        </p>
      ))}
    </div>
  )
}

const CHART_H = 220
const CHART_H_SM = 200

// ── Main component ───────────────────────────────────────────────
export default function Dashboard({ pendingCases, completedCases, mode }) {
  const [qaSearchId,        setQaSearchId]        = useState('')
  const [qaAgentFilter,     setQaAgentFilter]     = useState('All')
  const [mrSearchId,        setMrSearchId]        = useState('')
  const [mrAgentFilter,     setMrAgentFilter]     = useState('All')
  const [activeTab,         setActiveTab]         = useState(mode === 'hil' ? 'quality' : 'operations')

  const isHil = mode === 'hil'
  const tabs = isHil ? HIL_TABS : AUTO_TABS
  const defaultTab = isHil ? 'quality' : 'operations'
  const currentTab = tabs.find(t => t.id === activeTab) ? activeTab : defaultTab

  // When mode toggles, reset to that mode's first tab
  useEffect(() => { setActiveTab(isHil ? 'quality' : 'operations') }, [isHil])

  const mult = 1
  const qaRows = useMemo(() => generateAgentWorkload(), [])
  const qaVisibleRows = useMemo(() => (
    qaRows.filter((row) => {
      if (qaAgentFilter !== 'All' && row.agent !== qaAgentFilter) return false
      if (qaSearchId && !row.caseId.toLowerCase().includes(qaSearchId.toLowerCase())) return false
      return true
    })
  ), [qaRows, qaAgentFilter, qaSearchId])

  const mrModel = useMemo(() => buildManualReviewModel(completedCases ?? []), [completedCases])
  const mrAgentOptions = useMemo(() => {
    const s = new Set(mrModel.workloadRows.map((r) => r.agent).filter((a) => a && a !== '—'))
    return ['All', ...Array.from(s).sort()]
  }, [mrModel.workloadRows])
  const mrVisibleRows = useMemo(() => (
    mrModel.workloadRows.filter((row) => {
      if (mrAgentFilter !== 'All' && row.agent !== mrAgentFilter) return false
      if (mrSearchId && !row.caseId.toLowerCase().includes(mrSearchId.toLowerCase())) return false
      return true
    })
  ), [mrModel.workloadRows, mrAgentFilter, mrSearchId])
  const mrWorkloadTotalsVisible = useMemo(() => mrVisibleRows.reduce((acc, r) => {
    acc.total += r.total
    acc.accepted += r.accepted
    acc.rejected += r.rejected
    return acc
  }, { total: 0, accepted: 0, rejected: 0 }), [mrVisibleRows])
  const mrWorkloadTotalsAll = useMemo(() => mrModel.workloadRows.reduce((acc, r) => {
    acc.total += r.total
    acc.accepted += r.accepted
    acc.rejected += r.rejected
    return acc
  }, { total: 0, accepted: 0, rejected: 0 }), [mrModel.workloadRows])

  // Effective volume multiplier: HIL is ~19% of Auto. Filter mult applies on top.
  const volMult = mult * (isHil ? HIL_RATIO : 1)

  const completed  = completedCases?.length ?? 50
  // 6-month volume baselines (Auto)
  const totalDocs  = scaleN(845,   volMult)
  const totalPages = scaleN(54925, volMult)
  const thisWeek   = scaleN(32,    volMult)
  // Backlog: Auto = pending inbox count; HIL = QA cases sent but not yet reviewed
  const backlog    = isHil ? Math.max(0, Math.round(6 * mult)) : (pendingCases?.length ?? 10)
  const slaRate    = Math.max(70, Math.round((94.2 - (1 - mult) * 8) * 10) / 10)
  const failRate   = Math.max(0, scaleF(1.4, mult))
  const monthlyVolume = useMemo(
    () => normalizeMonthlyVolume(
      BASE_MONTHLY_VOLUME.map((r) => ({
        month: r.month,
        docs: scaleN(r.docs, volMult),
        pages: scaleN(r.pages, volMult),
      })),
      totalDocs,
      totalPages,
    ),
    [volMult, totalDocs, totalPages],
  )

  const cumThroughput = useMemo(() => {
    let cumDocs = 0
    let cumPages = 0
    return monthlyVolume.map((r) => {
      cumDocs += r.docs
      cumPages += r.pages
      return { month: r.month, cumDocs, cumPages }
    })
  }, [monthlyVolume])

  const channelSplitProc = useMemo(() => normalizeSplitToTotal(BASE_CHANNEL_SPLIT, totalDocs, volMult), [totalDocs, volMult])
  const requestorSplitProc = useMemo(() => normalizeSplitToTotal(BASE_REQUESTOR_SPLIT, totalDocs, volMult), [totalDocs, volMult])
  const doctypeSplitProc = useMemo(() => normalizeSplitToTotal(BASE_DOCTYPE_SPLIT, totalDocs, volMult), [totalDocs, volMult])

  const slaActivityMonthly = useMemo(
    () => BASE_SLA_MONTHLY.map((row) => ({ month: row.month, hit: row.hit, missed: row.missed })),
    [],
  )

  const failuresMonthly = useMemo(() => monthlyVolume.map((row, i) => {
    const baseDoc = BASE_MONTHLY_VOLUME[i]?.docs ?? 1
    const baseFail = BASE_FAILURES_MONTHLY[i]?.failures ?? 0
    const failures = baseDoc > 0 ? Math.min(row.docs, Math.round((row.docs * baseFail) / baseDoc)) : 0
    const failPct = row.docs > 0 ? +((failures / row.docs) * 100).toFixed(2) : 0
    return { month: row.month, docs: row.docs, failures, failPct }
  }), [monthlyVolume])

  const totalProcessTimeSec = scaleN(12_619, volMult)
  const { procTimeRows, e2eRefSec, e2eAxisDomain } = useMemo(() => {
    const sumRaw = BASE_MONTHLY_TIME.reduce((s, r) => s + r.totalSec, 0)
    let rows = BASE_MONTHLY_TIME.map((r, i) => ({
      month: r.month,
      docs: monthlyVolume[i]?.docs ?? 0,
      totalSec: sumRaw ? Math.round((r.totalSec / sumRaw) * totalProcessTimeSec) : 0,
    }))
    rows[rows.length - 1].totalSec += totalProcessTimeSec - rows.reduce((s, x) => s + x.totalSec, 0)
    const withAvg = rows.map((r) => ({
      ...r,
      avgSec: r.docs > 0 ? Math.round((r.totalSec / r.docs) * 100) / 100 : 0,
    }))
    const docSum = withAvg.reduce((s, r) => s + r.docs, 0)
    const ref = docSum > 0 ? Math.round((totalProcessTimeSec / docSum) * 100) / 100 : 14.93
    const vals = withAvg.map((r) => r.avgSec)
    const pad = 0.45
    const lo = vals.length ? Math.min(...vals, ref) - pad : 14
    const hi = vals.length ? Math.max(...vals, ref) + pad : 16
    return {
      procTimeRows: withAvg,
      e2eRefSec: ref,
      e2eAxisDomain: [+lo.toFixed(2), +hi.toFixed(2)],
    }
  }, [monthlyVolume, totalProcessTimeSec])

  const pagesDist      = useMemo(() => BASE_PAGES_DIST.map(d => ({ ...d, count: scaleN(d.count, volMult) })), [volMult])
  const piiData        = useMemo(() => BASE_PII.map(d => ({ ...d, count: scaleN(d.count, volMult) })), [volMult])
  const confDist       = useMemo(() => BASE_CONF_DIST.map(d => ({ ...d, count: scaleN(d.count, volMult) })), [volMult])
  const reviewDaily    = useMemo(() => BASE_REVIEW_DAILY.map(d => ({ ...d, accepted: scaleN(d.accepted, mult), rejected: scaleN(d.rejected, mult), pending: scaleN(d.pending, mult) })), [mult])
  const confOverride   = BASE_CONF_OVERRIDE

  const tokens = {
    input_tokens:  scaleN(BASE_TOKENS.input_tokens,  volMult),
    output_tokens: scaleN(BASE_TOKENS.output_tokens, volMult),
    total_tokens:  scaleN(BASE_TOKENS.total_tokens,  volMult),
  }

  const tokenMonthly = useMemo(() => {
    const scaled = BASE_MONTHLY_TOKENS.map((r) => ({
      month: r.month,
      input: scaleN(r.input, volMult),
      output: scaleN(r.output, volMult),
    }))
    const si = scaled.reduce((s, r) => s + r.input, 0)
    const so = scaled.reduce((s, r) => s + r.output, 0)
    let out = scaled.map((r) => ({
      month: r.month,
      input: si ? Math.round((r.input / si) * tokens.input_tokens) : 0,
      output: so ? Math.round((r.output / so) * tokens.output_tokens) : 0,
    }))
    if (out.length) {
      out[out.length - 1].input += tokens.input_tokens - out.reduce((s, r) => s + r.input, 0)
      out[out.length - 1].output += tokens.output_tokens - out.reduce((s, r) => s + r.output, 0)
    }
    return out
  }, [volMult, tokens.input_tokens, tokens.output_tokens])

  /** Red reference on monthly token chart — horizontal line at 100M total tokens (Y-axis raw values) */
  const tokensMonthlyRefY = 100_000_000

  const pendingSafe = pendingCases ?? []
  const pendingChannelSplit = useMemo(() => {
    const counts = {}
    pendingSafe.forEach((c) => {
      const k = c.channel ?? 'Unknown'
      counts[k] = (counts[k] ?? 0) + 1
    })
    return Object.entries(counts).map(([name, value], i) => ({
      name,
      value,
      color: [BLUE2, ORANGE1, NAVY, BLUE3][i % 4],
    }))
  }, [pendingSafe])

  const pendingRequestorSplit = useMemo(() => {
    const counts = {}
    pendingSafe.forEach((c) => {
      const k = c.requestedBy ?? 'Customer'
      counts[k] = (counts[k] ?? 0) + 1
    })
    return Object.entries(counts).map(([name, value], i) => ({
      name,
      value,
      color: [NAVY, BLUE2, ORANGE1, ORANGE3, BLUE3][i % 5],
    }))
  }, [pendingSafe])

  const pendingDocTypeSplit = useMemo(() => {
    const counts = {}
    pendingSafe.forEach((c) => {
      const idNum = parseInt((c.id || '').replace(/\D/g, '').slice(-3) || '0', 10)
      const t = PENDING_DOC_TYPE_BY_HASH[idNum % PENDING_DOC_TYPE_BY_HASH.length]
      counts[t] = (counts[t] ?? 0) + 1
    })
    return Object.entries(counts).map(([name, value], i) => ({
      name,
      value,
      color: [BLUE2, NAVY, ORANGE1, ORANGE3, BLUE3][i % 5],
    }))
  }, [pendingSafe])

  const liveBacklogPending = useMemo(() => {
    const labels = [
      { bucket: '<1d', fill: GREEN },
      { bucket: '1–3d', fill: BLUE2 },
      { bucket: '3–7d', fill: ORANGE3 },
      { bucket: '7–14d', fill: ORANGE1 },
      { bucket: '>14d', fill: RED },
    ]
    const rows = labels.map((l) => ({ ...l, count: 0 }))
    pendingSafe.forEach((c) => {
      const rem = liveDaysRemainingForPendingCase(c)
      const days =
        rem != null
          ? rem
          : Math.max(
              0,
              Math.floor(
                (Date.now() - (c.submittedAt ? new Date(c.submittedAt) : parseUKDateStr(c.dateReceived)).getTime()) /
                  86_400_000,
              ),
            )
      const b = bucketPendingAge(days)
      const row = rows.find((r) => r.bucket === b)
      if (row) row.count += 1
    })
    return rows
  }, [pendingSafe])

  const totalPagesPending = useMemo(() =>
    pendingSafe.reduce((sum, c) => {
      const idx = parseInt((c.id || '0').replace(/\D/g, '').slice(-1), 10) % 10
      return sum + (PAGES_PER_PENDING_DOC[idx] ?? 65)
    }, 0),
    [pendingSafe],
  )

  const oldestPendingLabel = useMemo(() => {
    if (!pendingSafe.length) return '—'
    let best = null
    let bestT = null
    pendingSafe.forEach((c) => {
      const d = c.submittedAt ? new Date(c.submittedAt) : parseUKDateStr(c.dateReceived)
      if (bestT === null || d < bestT) { bestT = d; best = c }
    })
    const days = Math.max(0, Math.floor((Date.now() - bestT.getTime()) / 86_400_000))
    return `${best.dateReceived} (${days} days)`
  }, [pendingSafe])

  const timeRequiredPendingSec = totalPagesPending * 2

  const llmAvgE2e = scaleF(14.9, mult)
  const llmP95 = scaleF(28.4, mult)

  // 6-month redaction totals — ~28k across 845 docs
  const totalRedactions = scaleN(28000, volMult)
  const avgRedPerPage   = totalPages > 0 ? (totalRedactions / totalPages).toFixed(2) : '0'
  const partialReds     = scaleN(7800, volMult)
  const fullBoxReds     = totalRedactions - partialReds
  const dsFields        = scaleN(18500, volMult)
  const tpFields        = scaleN(9500,  volMult)

  // HIL-only confusion matrix — 161 docs × ~250 box decisions/doc
  const tp = scaleN(4900,  mult)
  const tn = scaleN(34200, mult)
  const fp = scaleN(430,   mult)
  const fn = scaleN(300,   mult)
  const prec   = (tp + fp) > 0 ? Math.round((tp / (tp + fp)) * 100) : 92
  const recall = (tp + fn) > 0 ? Math.round((tp / (tp + fn)) * 100) : 94
  const f1     = prec + recall > 0 ? Math.round(2 * prec * recall / (prec + recall)) : 93
  const fpRate = (fp + tn) > 0 ? Math.round((fp / (fp + tn)) * 100 * 10) / 10 : 1.2
  const fnRate = (fn + tp) > 0 ? Math.round((fn / (fn + tp)) * 100 * 10) / 10 : 5.8

  // ── Tab renderer ──────────────────────────────────────────────
  const renderTab = () => {
    switch (currentTab) {

      // ═══ OPERATIONS ═══════════════════════════════════════════
      case 'operations':
        return (
          <div className="dash-tab-content">
            {/* ── Section 1 — Docs Processed (6-month corpus) ── */}
            <div className="dash-kpi-row">
              <KPICard label="Total Documents Processed" value={totalDocs.toLocaleString()} trend={12} accent="blue" />
              <KPICard label="Total Pages Processed" value={totalPages.toLocaleString()} trend={8} accent="blue" />
              <KPICard label="SLA Compliance" value={`${slaRate}%`} trend={2} accent="blue" />
              <KPICard label="Processing Failure Rate" value={`${failRate.toFixed(1)}%`} trend={-21} accent="orange" />
            </div>

            <div className="dash-chart-row">
              <ChartCard title="Monthly Volume Chart" className="dash-chart-100">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <ComposedChart data={monthlyVolume} margin={{ top: 56, right: 12, left: -10, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis yAxisId="L" domain={[0, 200]} tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis yAxisId="R" orientation="right" domain={[0, 14000]} tick={{ fontSize: 10, fill: MUTED }} />
                    <Tooltip content={<Tip />} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar isAnimationActive={false} yAxisId="L" dataKey="docs" name="Documents" fill={BLUE2} radius={[3, 3, 0, 0]}>
                      <LabelList
                        dataKey="docs"
                        position="center"
                        fontSize={10}
                        fill="#ffffff"
                        fontWeight={700}
                        style={{ textShadow: '0 1px 2px rgba(15,33,69,0.55)' }}
                      />
                    </Bar>
                    <Line isAnimationActive={false} yAxisId="R" type="monotone" dataKey="pages" name="Pages" stroke={ORANGE1} strokeWidth={2} dot={{ r: 4, fill: ORANGE1, stroke: '#fff', strokeWidth: 1 }}>
                      <LabelList
                        dataKey="pages"
                        position="top"
                        offset={44}
                        fontSize={10}
                        fill={ORANGE1}
                        fontWeight={700}
                        style={{ textShadow: '0 0 4px #fff, 0 0 10px #fff' }}
                      />
                    </Line>
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div className="dash-chart-row">
              <ChartCard title="Channel" className="dash-chart-33eq">
                <ResponsiveContainer width="100%" height={CHART_H_SM + 30}>
                  <PieChart>
                    <Pie isAnimationActive={false} data={channelSplitProc} cx="50%" cy="56%" innerRadius={38} outerRadius={58} paddingAngle={3} dataKey="value" nameKey="name" label={pieValueLabel} labelLine>
                      {channelSplitProc.map((e, i) => <Cell key={i} fill={e.color} />)}
                    </Pie>
                    <Tooltip formatter={(v) => [`${Number(v).toLocaleString()} docs`, 'Count']} />
                    <Legend
                      wrapperStyle={{ fontSize: 10 }}
                      formatter={(v) => {
                        const total = channelSplitProc.reduce((s, d) => s + (Number(d.value) || 0), 0)
                        const row = channelSplitProc.find((d) => d.name === v)
                        const pct = total > 0 ? (((Number(row?.value) || 0) / total) * 100).toFixed(1) : '0.0'
                        return `${v} (${pct}%)`
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Requestors" className="dash-chart-33eq">
                <ResponsiveContainer width="100%" height={CHART_H_SM + 30}>
                  <BarChart data={requestorSplitProc} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: MUTED }}
                      tickFormatter={(name) => {
                        const total = requestorSplitProc.reduce((s, d) => s + (Number(d.value) || 0), 0)
                        const row = requestorSplitProc.find((d) => d.name === name)
                        const pct = total > 0 ? (((Number(row?.value) || 0) / total) * 100).toFixed(1) : '0.0'
                        return `${name} (${pct}%)`
                      }}
                    />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} allowDecimals={false} />
                    <Tooltip formatter={(v) => [`${Number(v).toLocaleString()} docs`, 'Count']} />
                    <Bar isAnimationActive={false} dataKey="value" name="Requestors" radius={[3, 3, 0, 0]}>
                      <LabelList
                        dataKey="value"
                        position="top"
                        fontSize={10}
                        fill={NAVY}
                        formatter={(v) => Number(v).toLocaleString()}
                      />
                      {requestorSplitProc.map((e, i) => <Cell key={i} fill={e.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Document Type" className="dash-chart-33eq">
                <ResponsiveContainer width="100%" height={CHART_H_SM + 30}>
                  <Treemap
                    data={doctypeSplitProc}
                    dataKey="value"
                    nameKey="name"
                    stroke="#ffffff"
                    fill={BLUE2}
                    content={({ x, y, width, height, name, value, payload }) => {
                      const tileColor = payload?.color || payload?.payload?.color || doctypeSplitProc.find((d) => d.name === name)?.color || BLUE2
                      const total = doctypeSplitProc.reduce((s, d) => s + (Number(d.value) || 0), 0)
                      const pct = total > 0 ? ((Number(value) || 0) / total) * 100 : 0
                      const canShowName = width > 58 && height > 22
                      const canShowValue = width > 54 && height > 24
                      const shortName = (
                        name === 'Hire Purchase' ? 'Hire Purchase'
                          : name === 'Agent Notes' ? 'Agent Notes'
                            : name === 'Govt ID' ? 'Govt ID'
                              : name
                      )
                      const nameFontSize = width > 140 ? 15 : width > 110 ? 13 : 10
                      const valueFontSize = width > 140 ? 13 : width > 100 ? 12 : 10
                      const valueText = `(${Number(value).toLocaleString()}) ${pct.toFixed(1)}%`
                      const valueX = canShowName ? x + 8 : x + width / 2
                      const valueY = canShowName ? y + 36 : y + height / 2 + 4
                      const valueAnchor = canShowName ? 'start' : 'middle'
                      return (
                        <g>
                          <rect x={x} y={y} width={width} height={height} style={{ fill: tileColor, stroke: '#ffffff', strokeWidth: 2 }} />
                          {canShowName ? (
                            <text x={x + 8} y={y + 18} fill="#ffffff" fontSize={nameFontSize} fontWeight={800} style={{ paintOrder: 'stroke fill', stroke: 'rgba(15,33,69,0.55)', strokeWidth: 2 }}>
                              {shortName}
                            </text>
                          ) : null}
                          {canShowValue ? (
                            <text x={valueX} y={valueY} textAnchor={valueAnchor} fill="#ffffff" fontSize={valueFontSize} fontWeight={800} style={{ paintOrder: 'stroke fill', stroke: 'rgba(15,33,69,0.55)', strokeWidth: 2 }}>
                              {valueText}
                            </text>
                          ) : null}
                        </g>
                      )
                    }}
                  >
                    <Tooltip formatter={(v) => [`${Number(v).toLocaleString()} docs`, 'Count']} />
                  </Treemap>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div className="dash-chart-row">
              <ChartCard title="SLA Compliance Trend" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <LineChart
                    data={slaActivityMonthly.map((row) => {
                      const total = (row.hit || 0) + (row.missed || 0)
                      const rate = total > 0 ? +(((row.hit || 0) / total) * 100).toFixed(1) : 0
                      return { month: row.month, rate }
                    })}
                    margin={{ top: 4, right: 12, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis domain={[70, 100]} tick={{ fontSize: 10, fill: MUTED }} />
                    <Tooltip content={<Tip />} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <ReferenceLine y={90} stroke={RED} strokeDasharray="4 2" label={{ value: '90% Target', fill: RED, fontSize: 9, position: 'insideTopRight' }} />
                    <Line isAnimationActive={false} dataKey="rate" name="SLA Compliance Trend" stroke={GREEN} strokeWidth={2.5} dot={{ r: 3, fill: GREEN }} activeDot={{ r: 5 }}>
                      <LabelList dataKey="rate" position="top" fontSize={10} fill={GREEN} formatter={(v) => `${Number(v).toFixed(1)}%`} />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Processing Failure Rate" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <ComposedChart data={failuresMonthly} margin={{ top: 56, right: 12, left: -10, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis yAxisId="L" tick={{ fontSize: 10, fill: MUTED }} allowDecimals={false} />
                    <YAxis yAxisId="R" orientation="right" domain={[0, 5]} tick={{ fontSize: 10, fill: MUTED }} tickFormatter={(v) => `${v}%`} />
                    <Tooltip content={<Tip />} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar isAnimationActive={false} yAxisId="L" dataKey="failures" name="Failures" fill={RED} radius={[3, 3, 0, 0]} />
                    <Line isAnimationActive={false} yAxisId="R" type="monotone" dataKey="failPct" name="Failure %" stroke={NAVY} strokeWidth={2} dot={{ r: 4, fill: NAVY, stroke: '#fff', strokeWidth: 1 }}>
                      <LabelList
                        dataKey="failPct"
                        position="top"
                        offset={44}
                        fontSize={10}
                        fill={RED_LABEL}
                        fontWeight={700}
                        formatter={(v) => `${v}%`}
                        style={chartLabelStroke}
                      />
                    </Line>
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            {/* ── Section 2 — LLM Usage (derived from corpus) ── */}
            <div className="dash-llm-kpi-strip">
              <div className="dash-filter-mode-badge">LLM Usage on processed documents</div>
            </div>
            <div className="dash-kpi-row">
              <KPICard label="Total Process Time" value={formatHms(totalProcessTimeSec)} accent="blue" />
              <KPICard label="Total Tokens" value={formatTokensM(tokens.total_tokens)} accent="blue" />
              <KPICard label="Avg Process Time / Document" value={`${llmAvgE2e.toFixed(1)} s`} accent="orange" />
              <KPICard label="Highest Process Time" value={`${llmP95.toFixed(1)} s`} accent="orange" />
            </div>

            <div className="dash-chart-row">
              <ChartCard title="Monthly Processing Time" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <ComposedChart data={procTimeRows} margin={{ top: 56, right: 12, left: -10, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis yAxisId="L" tick={{ fontSize: 10, fill: MUTED }} allowDecimals={false} />
                    <YAxis
                      yAxisId="R"
                      orientation="right"
                      domain={e2eAxisDomain}
                      tick={{ fontSize: 10, fill: MUTED }}
                      tickFormatter={(v) => `${Number(v).toFixed(1)}`}
                    />
                    <Tooltip content={<Tip />} />
                    <Legend
                      content={() => (
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, fontSize: 10, marginTop: 2 }}>
                          <span style={{ color: RED, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 14, borderTop: `2px dashed ${RED}` }} />
                            Overall Avg Processing Time
                          </span>
                          <span style={{ color: ORANGE1, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 14, borderTop: `2px solid ${ORANGE1}` }} />
                            Avg Processing Time/Document
                          </span>
                          <span style={{ color: BLUE2, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 10, height: 10, background: BLUE2, display: 'inline-block' }} />
                            Documents
                          </span>
                        </div>
                      )}
                    />
                    <ReferenceLine yAxisId="R" y={e2eRefSec} stroke={RED} strokeWidth={1.5} strokeDasharray="5 5" />
                    <Bar isAnimationActive={false} yAxisId="L" dataKey="docs" name="Documents" fill={BLUE2} radius={[3, 3, 0, 0]}>
                      <LabelList
                        dataKey="docs"
                        position="center"
                        fontSize={10}
                        fill="#ffffff"
                        fontWeight={700}
                        style={{ textShadow: '0 1px 2px rgba(15,33,69,0.55)' }}
                      />
                    </Bar>
                    <Line isAnimationActive={false} yAxisId="R" type="monotone" dataKey="avgSec" name="Avg Processing Time/Document" stroke={ORANGE1} strokeWidth={2} dot={{ r: 4, fill: ORANGE1, stroke: '#fff', strokeWidth: 1 }}>
                      <LabelList
                        dataKey="avgSec"
                        position="top"
                        offset={44}
                        fontSize={10}
                        fill={ORANGE1}
                        fontWeight={700}
                        formatter={(v) => (v == null || Number.isNaN(+v) ? '' : `${Number(v).toFixed(1)}s`)}
                        style={{ textShadow: '0 0 4px #fff, 0 0 10px #fff' }}
                      />
                    </Line>
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Monthly Token Consumption" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <BarChart data={tokenMonthly} margin={{ top: 28, right: 8, left: -10, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} tickFormatter={(v) => formatTokensAxisM(v)} />
                    <Tooltip content={<Tip />} />
                    <Legend
                      content={() => (
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, fontSize: 10, marginTop: 2 }}>
                          <span style={{ color: RED, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 14, borderTop: `2px dashed ${RED}` }} />
                            Overall avg Token Consumption
                          </span>
                          <span style={{ color: BLUE2, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 10, height: 10, background: BLUE2, display: 'inline-block' }} />
                            Input
                          </span>
                          <span style={{ color: ORANGE1, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 10, height: 10, background: ORANGE1, display: 'inline-block' }} />
                            Output
                          </span>
                        </div>
                      )}
                    />
                    <ReferenceLine
                      y={tokensMonthlyRefY}
                      stroke={RED}
                      strokeWidth={1.5}
                      strokeDasharray="5 5"
                      label={{
                        value: '100M',
                        fill: RED,
                        fontSize: 10,
                        fontWeight: 700,
                        position: 'right',
                      }}
                    />
                    <Bar isAnimationActive={false} dataKey="input" name="Input" stackId="a" fill={BLUE2} radius={[0, 0, 0, 0]}>
                      <LabelList dataKey="input" position="center" fontSize={9} fill="#fff" formatter={(v) => `${(v / 1e6).toFixed(1)}M`} />
                    </Bar>
                    <Bar isAnimationActive={false} dataKey="output" name="Output" stackId="a" fill={ORANGE1} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey="output" position="center" fontSize={9} fill="#fff" formatter={(v) => `${(v / 1e6).toFixed(1)}M`} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

          </div>
        )

      // ═══ REDACTION METRICS ════════════════════════════════════
      case 'redactions':
        return (
          <div className="dash-tab-content">
            <div className="dash-kpi-row">
              <KPICard label="Total Documents Processed" value={(845).toLocaleString('en-US')} accent="blue" />
              <KPICard label="Total Fields" value={(210_000).toLocaleString('en-US')} accent="orange" />
              <KPICard label="Total Redactions" value={(37_100).toLocaleString('en-US')} accent="blue" />
            </div>

            <div className="dash-chart-row">
              <ChartCard title="Redaction Rate by Document Type" className="dash-chart-33eq">
                <ResponsiveContainer width="100%" height={CHART_H + 30}>
                  <BarChart data={BASE_REDACT_BY_TYPE} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="type" tick={{ fontSize: 9, fill: MUTED }} />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} unit="%" />
                    <Tooltip content={<Tip />} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar isAnimationActive={false} dataKey="redacted" name="Redacted %" fill={RED}   radius={[3,3,0,0]}>
                      <LabelList dataKey="redacted" position="top" fontSize={10} fill={RED} formatter={(v) => `${Number(v).toLocaleString()}%`} />
                    </Bar>
                    <Bar isAnimationActive={false} dataKey="kept"     name="Kept %"     fill={GREEN} radius={[3,3,0,0]}>
                      <LabelList dataKey="kept" position="top" fontSize={10} fill={GREEN} formatter={(v) => `${Number(v).toLocaleString()}%`} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="PII Categories Detected" className="dash-chart-33eq">
                <ResponsiveContainer width="100%" height={CHART_H + 30}>
                  <Treemap
                    data={piiData.map((item, i) => ({ ...item, color: PII_COLORS[i % PII_COLORS.length] }))}
                    dataKey="count"
                    nameKey="name"
                    stroke="#ffffff"
                    fill={BLUE2}
                    content={({ x, y, width, height, name, value, payload }) => {
                      const colorIndex = piiData.findIndex((item) => item.name === name)
                      const fallbackColor = colorIndex >= 0 ? PII_COLORS[colorIndex % PII_COLORS.length] : PII_COLORS[0]
                      const tileColor = payload?.color || payload?.payload?.color || fallbackColor
                      const total = piiData.reduce((s, item) => s + (Number(item.count) || 0), 0)
                      const pct = total > 0 ? ((Number(value) || 0) / total) * 100 : 0
                      const showName = width > 90 && height > 38
                      const shortName = (
                        name === 'Third Party Name' ? 'Third Party'
                          : name === 'Contact Details' ? 'Contact'
                            : name === 'Account No.' ? 'Account'
                              : name
                      )
                      const compactName = width > 70 || height > 28
                      const inlineValueX = showName ? x + 8 : (compactName ? x + 6 : x + width / 2)
                      const inlineValueAnchor = showName ? 'start' : (compactName ? 'start' : 'middle')
                      const inlineValueFontSize = showName ? 13 : 11
                      const inlineValueY = showName ? y + 38 : (compactName ? y + 30 : y + height / 2 + 8)
                      return (
                        <g>
                          <rect x={x} y={y} width={width} height={height} style={{ fill: tileColor, stroke: '#ffffff', strokeWidth: 2 }} />
                          {showName ? (
                            <text x={x + 8} y={y + 18} fill="#ffffff" fontSize={12} fontWeight={800} style={{ paintOrder: 'stroke fill', stroke: 'rgba(15,33,69,0.55)', strokeWidth: 2 }}>
                              {name}
                            </text>
                          ) : compactName ? (
                            <text x={x + 6} y={y + 14} fill="#ffffff" fontSize={10} fontWeight={800} style={{ paintOrder: 'stroke fill', stroke: 'rgba(15,33,69,0.55)', strokeWidth: 2 }}>
                              {shortName}
                            </text>
                          ) : null}
                          {showName ? (
                            <text x={inlineValueX} y={inlineValueY} textAnchor={inlineValueAnchor} fill="#ffffff" fontSize={inlineValueFontSize} fontWeight={800} style={{ paintOrder: 'stroke fill', stroke: 'rgba(15,33,69,0.55)', strokeWidth: 2 }}>
                              ({Number(value).toLocaleString()}) {pct.toFixed(1)}%
                            </text>
                          ) : (
                            <text x={inlineValueX} y={inlineValueY} textAnchor={inlineValueAnchor} fill="#ffffff" fontSize={inlineValueFontSize} fontWeight={800} style={{ paintOrder: 'stroke fill', stroke: 'rgba(15,33,69,0.55)', strokeWidth: 2 }}>
                              ({Number(value).toLocaleString()}) {pct.toFixed(1)}%
                            </text>
                          )}
                        </g>
                      )
                    }}
                  >
                    <Tooltip formatter={(v) => [`${Number(v).toLocaleString()}`, 'Count']} />
                  </Treemap>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="LLM Confidence Score Distribution" className="dash-chart-33eq">
                <ResponsiveContainer width="100%" height={CHART_H + 32}>
                  <BarChart data={confDist} margin={{ top: 6, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis
                      dataKey="bucket"
                      height={34}
                      tick={{ fontSize: 10, fill: MUTED }}
                      label={{ value: 'LLM Confidence', position: 'insideBottom', offset: 2, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis
                      width={56}
                      tick={{ fontSize: 10, fill: MUTED }}
                      label={{ value: 'No of Redacted Fields', angle: -90, position: 'insideLeft', textAnchor: 'middle', dy: 0, fill: MUTED, fontSize: 11 }}
                    />
                    <Tooltip content={<Tip />} />
                    <Bar isAnimationActive={false} dataKey="count" name="Decisions" fill={BLUE1} radius={[3,3,0,0]}>
                      <LabelList dataKey="count" position="top" offset={8} fontSize={10} fill={NAVY} formatter={(v) => Number(v).toLocaleString()} />
                      {confDist.map((_, i) => <Cell key={i} fill={[RED, ORANGE1, BLUE3, GREEN][i]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </div>
        )

      // ═══ QA VALIDATION (AUTO) ═════════════════════════════════
      case 'qa-validation': {
        const qaPrecision = Math.round((QA_BASE.tp / (QA_BASE.tp + QA_BASE.fp)) * 100)
        const qaRecall = Math.round((QA_BASE.tp / (QA_BASE.tp + QA_BASE.fn)) * 100)
        const qaF1 = Math.round((2 * qaPrecision * qaRecall) / (qaPrecision + qaRecall))
        const qaAcceptRate = Math.round((QA_ACCEPTED_FIELDS / QA_TOTAL_FIELDS) * 100)
        const qaOverrideRate = Math.round((QA_REJECTED_FIELDS / QA_TOTAL_FIELDS) * 100)
        const qaAgreePct = Math.round((QA_ACCEPTED_FIELDS / QA_TOTAL_FIELDS) * 100)
        const qaDisagreePct = Math.round((QA_REJECTED_FIELDS / QA_TOTAL_FIELDS) * 100)
        const fpConfidenceData = FP_BY_CONFIDENCE.map((d) => ({
          ...d,
          fpRate: +((d.fp / d.total) * 100).toFixed(1),
          fpLabel: fmtPctRaw(d.fp, d.total),
        }))
        const fnConfidenceData = FN_BY_CONFIDENCE.map((d) => ({
          ...d,
          fnLabel: fmtPctRaw(d.fn, FN_TOTAL),
        }))
        const workloadTotals = qaRows.reduce((acc, r) => {
          acc.total += r.total
          acc.accepted += r.accepted
          acc.rejected += r.rejected
          return acc
        }, { total: 0, accepted: 0, rejected: 0 })
        const qaConfusionMatrixData = [
          { label: 'TP', title: 'True Positive', value: QA_BASE.tp, percentage: (QA_BASE.tp / QA_TOTAL_FIELDS) * 100, fillClass: 'qa-cm-fill-tp' },
          { label: 'TN', title: 'True Negative', value: QA_BASE.tn, percentage: (QA_BASE.tn / QA_TOTAL_FIELDS) * 100, fillClass: 'qa-cm-fill-tn' },
          { label: 'FP', title: 'False Positive', value: QA_BASE.fp, percentage: (QA_BASE.fp / QA_TOTAL_FIELDS) * 100, fillClass: 'qa-cm-fill-fp' },
          { label: 'FN', title: 'False Negative', value: QA_BASE.fn, percentage: (QA_BASE.fn / QA_TOTAL_FIELDS) * 100, fillClass: 'qa-cm-fill-fn' },
        ]
        const qaConfusionMax = Math.max(...qaConfusionMatrixData.map((d) => d.value), 1)
        return (
          <div className="dash-tab-content">
            <div className="dash-kpi-row">
              <KPICard label="Cases Reviewed" value={QA_BASE.cases.toLocaleString()} accent="blue" />
              <KPICard label="Total Fields" value={QA_TOTAL_FIELDS.toLocaleString()} accent="blue" />
              <KPICard label="Accepted Fields" value={QA_ACCEPTED_FIELDS.toLocaleString()} trend={98} accent="blue" />
              <KPICard label="Rejected Fields" value={QA_REJECTED_FIELDS.toLocaleString()} trend={-2} accent="orange" />
            </div>

            <div className="dash-chart-row">
              <ChartCard title="Confusion Matrix" className="dash-chart-half">
                <div className="qa-cm-bars-wrap">
                  {qaConfusionMatrixData.map((item) => {
                    const fillPct = (item.value / qaConfusionMax) * 100
                    return (
                      <div key={item.label} className="qa-cm-bar-card">
                        <div className="qa-cm-bar-head">
                          <span className="qa-cm-bar-label">{item.label}</span>
                          <span className="qa-cm-bar-title">{item.title}</span>
                        </div>
                        <div className="qa-cm-bar-track">
                          <div className={`qa-cm-bar-fill ${item.fillClass}`} style={{ height: `${fillPct}%` }} />
                        </div>
                        <div className="qa-cm-bar-meta">
                          <strong>{item.value.toLocaleString()}</strong>
                          <span>{item.percentage.toFixed(1)}%</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="qa-cm-bars-note">
                  Fixed-height bars; fill area is proportional to each metric value.
                </div>
              </ChartCard>

              <ChartCard title="Model F1 Drift" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H + 28}>
                  <LineChart data={F1_DRIFT_MONTHLY} margin={{ top: 2, right: 10, left: -8, bottom: -6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: MUTED }} />
                    <YAxis domain={[75, 100]} tick={{ fontSize: 10, fill: MUTED }} unit="%" />
                    <Tooltip formatter={(v) => [`${v}%`, 'F1']} />
                    <Legend
                      content={() => (
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, fontSize: 10, marginTop: 0 }}>
                          <span style={{ color: BLUE2, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 14, borderTop: `2px solid ${BLUE2}` }} />
                            Model F1 Drift %
                          </span>
                        </div>
                      )}
                    />
                    <ReferenceLine
                      y={F1_THRESHOLD}
                      stroke={RED}
                      strokeDasharray="4 2"
                      label={{ value: 'Threshold (80%)', position: 'insideTopRight', dy: -14, fill: RED, fontSize: 11, fontWeight: 700 }}
                    />
                    <Line isAnimationActive={false} dataKey="f1" stroke={BLUE2} strokeWidth={3} dot={{ r: 5, fill: BLUE2 }} activeDot={{ r: 7, fill: BLUE1 }}>
                      <LabelList dataKey="f1" position="top" fontSize={11} fill={NAVY} formatter={(v) => `${v}%`} />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div className="dash-chart-row">
              {/*
                <ChartCard title="False Positives by PII Category" className="dash-chart-half">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={FP_BY_PII} layout="vertical" margin={{ top: 8, right: 70, left: 8, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, 'dataMax + 20']}
                        height={52}
                        tick={{ fontSize: 11, fill: MUTED }}
                        label={{ value: 'No of Redacted Fields', position: 'insideBottom', offset: -8, fill: MUTED, fontSize: 11 }}
                      />
                      <YAxis type="category" dataKey="category" tick={{ fontSize: 11, fill: MUTED }} width={92} />
                      <Tooltip formatter={(v) => [fmtPctRaw(v, FP_TOTAL), 'False Positives']} />
                      <Bar isAnimationActive={false} dataKey="value" barSize={20} radius={[0, 4, 4, 0]}>
                        {FP_BY_PII.map((row) => <Cell key={row.category} fill={row.color} />)}
                        <LabelList dataKey="value" position="right" offset={8} fontSize={11} fill={NAVY} formatter={(v) => fmtPctRaw(v, FP_TOTAL)} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="False Positives by LLM Confidence" className="dash-chart-half">
                  <ResponsiveContainer width="100%" height={CHART_H_SM + 56}>
                    <ComposedChart data={fpConfidenceData} margin={{ top: 24, right: 10, left: 22, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                      <XAxis
                        dataKey="bucket"
                        interval={0}
                        height={52}
                        tick={{ fontSize: 10, fill: MUTED }}
                        tickMargin={10}
                        angle={-16}
                        textAnchor="end"
                        label={{ value: 'LLM Confidence', position: 'insideBottom', offset: -8, fill: MUTED, fontSize: 11 }}
                      />
                      <YAxis
                        yAxisId="L"
                        width={64}
                        tick={{ fontSize: 10, fill: MUTED }}
                        domain={[0, 'dataMax + 320']}
                        label={{ value: 'No of Redacted Fields', angle: -90, position: 'insideLeft', textAnchor: 'middle', dy: 0, fill: MUTED, fontSize: 11 }}
                      />
                      <YAxis yAxisId="R" orientation="right" unit="%" domain={[0, 35]} tick={{ fontSize: 10, fill: MUTED }} />
                      <Tooltip formatter={(v, name, item) => (name === 'FP Rate %'
                        ? [`${v}%`, 'FP rate']
                        : [fmtPctRaw(item?.payload?.fp ?? 0, item?.payload?.total ?? 1), 'FP in bucket'])}
                      />
                      <Bar isAnimationActive={false} yAxisId="L" dataKey="total" name="Flagged Volume" fill={BLUE3} radius={[3, 3, 0, 0]}>
                        <LabelList dataKey="fpLabel" position="top" offset={14} fontSize={10} fontWeight={500} fill={ORANGE1} />
                      </Bar>
                      <Line isAnimationActive={false} yAxisId="R" dataKey="fpRate" name="FP Rate %" stroke={NAVY} strokeWidth={2.5} dot={{ r: 4, fill: NAVY }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </ChartCard>
              */}
            </div>

            <div className="dash-chart-row">
              <ChartCard title="False Negatives by PII Category" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={FN_BY_PII} layout="vertical" margin={{ top: 8, right: 70, left: 8, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 'dataMax + 16']}
                      height={42}
                      tick={{ fontSize: 11, fill: MUTED }}
                      label={{ value: 'No of Redacted Fields', position: 'insideBottom', offset: -4, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis type="category" dataKey="category" tick={{ fontSize: 11, fill: MUTED }} width={92} />
                    <Tooltip formatter={(v) => [fmtPctRaw(v, FN_TOTAL), 'False Negatives']} />
                    <Bar isAnimationActive={false} dataKey="value" barSize={20} radius={[0, 4, 4, 0]}>
                      {FN_BY_PII.map((row) => <Cell key={row.category} fill={row.color} />)}
                      <LabelList dataKey="value" position="right" offset={8} fontSize={11} fill={NAVY} formatter={(v) => fmtPctRaw(v, FN_TOTAL)} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="False Negatives by LLM Confidence" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H_SM + 36}>
                  <BarChart data={fnConfidenceData} margin={{ top: 14, right: 10, left: 16, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis
                      dataKey="bucket"
                      interval={0}
                      height={40}
                      tick={{ fontSize: 10, fill: MUTED }}
                      tickMargin={6}
                      angle={-12}
                      textAnchor="end"
                      label={{ value: 'LLM Confidence', position: 'insideBottom', offset: -3, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis
                      width={64}
                      tick={{ fontSize: 10, fill: MUTED }}
                      label={{ value: 'No of Redacted Fields', angle: -90, position: 'insideLeft', textAnchor: 'middle', dy: 0, fill: MUTED, fontSize: 11 }}
                    />
                    <Tooltip formatter={(_v, _name, item) => [fmtPctRaw(item?.payload?.fn ?? 0, FN_TOTAL), 'False Negatives']} />
                    <Bar isAnimationActive={false} dataKey="fn" name="FN Volume" fill={BLUE3} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey="fnLabel" position="top" offset={14} fontSize={10} fontWeight={500} fill={NAVY} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <ChartCard title="Agent Workload" className="dash-chart-full">
              <div className="qa-workload-tools">
                <input
                  type="text"
                  className="dash-filter-select qa-workload-input"
                  placeholder="Search by Case ID..."
                  value={qaSearchId}
                  onChange={(e) => setQaSearchId(e.target.value)}
                />
                <select className="dash-filter-select qa-workload-input" value={qaAgentFilter} onChange={(e) => setQaAgentFilter(e.target.value)}>
                  <option value="All">All Agents</option>
                  {AGENT_POOL.map((agent) => <option key={agent} value={agent}>{agent}</option>)}
                </select>
                <span className="qa-card-subhead qa-workload-count">Showing {qaVisibleRows.length} of {qaRows.length} cases</span>
              </div>
              <div className="qa-workload-table-scroll">
                <table className="qa-workload-table">
                  <thead>
                    <tr>
                      <th>Case ID</th>
                      <th>Case Date</th>
                      <th>Agent Name</th>
                      <th>Process Time</th>
                      <th>Total Fields</th>
                      <th>Accepted</th>
                      <th>Rejected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {qaVisibleRows.map((row) => {
                      return (
                        <tr key={row.caseId}>
                          <td>{row.caseId}</td>
                          <td>{row.caseDate}</td>
                          <td>{row.agent}</td>
                          <td>{fmtTime(row.processSec)}</td>
                          <td>{row.total.toLocaleString()}</td>
                          <td>{row.accepted.toLocaleString()}</td>
                          <td className={row.rejected > 0 ? 'qa-rejected-pill' : ''}>{row.rejected.toLocaleString()}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>Visible totals</td>
                      <td>{qaVisibleRows.reduce((s, r) => s + r.total, 0).toLocaleString()}</td>
                      <td>{qaVisibleRows.reduce((s, r) => s + r.accepted, 0).toLocaleString()}</td>
                      <td>{qaVisibleRows.reduce((s, r) => s + r.rejected, 0).toLocaleString()}</td>
                    </tr>
                    <tr>
                      <td colSpan={3}>All rows reconciliation</td>
                      <td>{workloadTotals.total.toLocaleString()}</td>
                      <td>{workloadTotals.accepted.toLocaleString()}</td>
                      <td>{workloadTotals.rejected.toLocaleString()}</td>
                      <td>{qaAcceptRate}% / {qaOverrideRate}%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </ChartCard>
          </div>
        )
      }

      // ═══ MANUAL REVIEW (AUTO) — same layout as QA-VALIDATION, data from Inbox completed cases ══
      case 'manual-review': {
        const MR = mrModel
        const mrFpDenom = Math.max(1, MR.fp)
        const mrFnDenom = Math.max(1, MR.fn)
        const mrEvalDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        const mrF1Pass = MR.qaF1 >= F1_THRESHOLD
        const mrFpMax = Math.max(0, ...MR.fpByPii.map((row) => row.value || 0))
        const mrFnMax = Math.max(0, ...MR.fnByPii.map((row) => row.value || 0))
        const mrFpDomainMax = mrFpMax <= 10 ? mrFpMax + 2 : mrFpMax + Math.ceil(mrFpMax * 0.15)
        const mrFnDomainMax = mrFnMax <= 10 ? mrFnMax + 2 : mrFnMax + Math.ceil(mrFnMax * 0.15)
        return (
          <div className="dash-tab-content">
            <SectionLabel>Manual Review</SectionLabel>
            <div className="dash-kpi-row">
              <KPICard label="Cases Reviewed" value={MR.n.toLocaleString()} accent="blue" />
              <KPICard label="Total Fields" value={(1_578_000).toLocaleString('en-US')} accent="blue" />
              <KPICard label="Accepted Fields" value={MR.acceptedFields.toLocaleString()} accent="blue" />
              <KPICard label="Rejected Fields" value={MR.rejectedFields.toLocaleString()} accent="orange" />
              <KPICard label="Precision" value={`${MR.qaPrecision}%`} accent="blue" />
              <KPICard label="Recall" value={`${MR.qaRecall}%`} accent="blue" />
              <KPICard label="F1 Score" value={`${MR.qaF1}%`} accent="blue" />
            </div>

            <ChartCard title={`Confusion Metrics — Completed inbox (${MR.n} cases)`} className="dash-chart-full">
              <div className="qa-confusion-head">
                <div />
                <div className="qa-confusion-axis-label">LLM Redacted</div>
                <div className="qa-confusion-axis-label">LLM Did Not Redact</div>
              </div>
              <div className="qa-confusion-layout">
                <div className="qa-confusion-row-labels">
                  <div className="qa-confusion-axis-label">Agent Accepted</div>
                  <div className="qa-confusion-axis-label">Agent Rejected</div>
                </div>
                <div className="qa-confusion-grid">
                  <div className="qa-confusion-cell qa-confusion-tp">
                    <span className="qa-confusion-title">True Positive</span>
                    <span className="qa-confusion-context">LLM Redacted + Agent Accepted</span>
                    <strong className="qa-confusion-metric">{fmtPctRaw(MR.tp, MR.totalDecisions)}</strong>
                  </div>
                  <div className="qa-confusion-cell qa-confusion-tn">
                    <span className="qa-confusion-title">True Negative</span>
                    <span className="qa-confusion-context">LLM Did Not Redact + Agent Left-Alone</span>
                    <strong className="qa-confusion-metric">{fmtPctRaw(MR.tn, MR.totalDecisions)}</strong>
                  </div>
                  <div className="qa-confusion-cell qa-confusion-fp">
                    <span className="qa-confusion-title">False Positive</span>
                    <span className="qa-confusion-context">LLM Redacted + Agent Rejected</span>
                    <strong className="qa-confusion-metric">{fmtPctRaw(MR.fp, MR.totalDecisions)}</strong>
                  </div>
                  <div className="qa-confusion-cell qa-confusion-fn">
                    <span className="qa-confusion-title">False Negative</span>
                    <span className="qa-confusion-context">LLM Did Not Redact + Agent Added</span>
                    <strong className="qa-confusion-metric">{fmtPctRaw(MR.fn, MR.totalDecisions)}</strong>
                  </div>
                </div>
              </div>
            </ChartCard>

            <div className="dash-chart-row">
              <ChartCard title="False Positives by PII Category" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={MR.fpByPii} layout="vertical" margin={{ top: 8, right: 70, left: 8, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, mrFpDomainMax]}
                      height={52}
                      tick={{ fontSize: 11, fill: MUTED }}
                      label={{ value: 'No of Redacted Fields', position: 'insideBottom', offset: -8, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis type="category" dataKey="category" tick={{ fontSize: 11, fill: MUTED }} width={92} />
                    <Tooltip formatter={(v) => [fmtPctRaw(v, mrFpDenom), 'False Positives']} />
                    <Bar isAnimationActive={false} dataKey="value" barSize={20} radius={[0, 4, 4, 0]}>
                      {MR.fpByPii.map((row) => <Cell key={row.category} fill={row.color} />)}
                      <LabelList dataKey="value" position="right" offset={8} fontSize={11} fill={NAVY} formatter={(v) => fmtPctRaw(v, mrFpDenom)} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="False Positives by LLM Confidence" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H_SM + 56}>
                  <ComposedChart data={MR.fpConfidenceData} margin={{ top: 24, right: 10, left: 22, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis
                      dataKey="bucket"
                      interval={0}
                      height={52}
                      tick={{ fontSize: 10, fill: MUTED }}
                      tickMargin={10}
                      angle={-16}
                      textAnchor="end"
                      label={{ value: 'LLM Confidence', position: 'insideBottom', offset: -8, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis
                      yAxisId="L"
                      width={64}
                      tick={{ fontSize: 10, fill: MUTED }}
                      domain={[0, 'dataMax + 320']}
                      label={{ value: 'No of Redacted Fields', angle: -90, position: 'insideLeft', textAnchor: 'middle', dy: 0, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis yAxisId="R" orientation="right" unit="%" domain={[0, 35]} tick={{ fontSize: 10, fill: MUTED }} />
                    <Tooltip formatter={(v, name, item) => (name === 'FP Rate %'
                      ? [`${v}%`, 'FP rate']
                      : [fmtPctRaw(item?.payload?.fp ?? 0, item?.payload?.total ?? 1), 'FP in bucket'])}
                    />
                    <Bar isAnimationActive={false} yAxisId="L" dataKey="total" name="Flagged Volume" fill={BLUE3} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey="fpLabel" position="top" offset={14} fontSize={10} fontWeight={500} fill={ORANGE1} />
                    </Bar>
                    <Line isAnimationActive={false} yAxisId="R" dataKey="fpRate" name="FP Rate %" stroke={NAVY} strokeWidth={2.5} dot={{ r: 4, fill: NAVY }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <div className="dash-chart-row">
              <ChartCard title="False Negatives by PII Category" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={MR.fnByPii} layout="vertical" margin={{ top: 8, right: 70, left: 8, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, mrFnDomainMax]}
                      height={52}
                      tick={{ fontSize: 11, fill: MUTED }}
                      label={{ value: 'No of Redacted Fields', position: 'insideBottom', offset: -8, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis type="category" dataKey="category" tick={{ fontSize: 11, fill: MUTED }} width={92} />
                    <Tooltip formatter={(v) => [fmtPctRaw(v, mrFnDenom), 'False Negatives']} />
                    <Bar isAnimationActive={false} dataKey="value" barSize={20} radius={[0, 4, 4, 0]}>
                      {MR.fnByPii.map((row) => <Cell key={row.category} fill={row.color} />)}
                      <LabelList dataKey="value" position="right" offset={8} fontSize={11} fill={NAVY} formatter={(v) => fmtPctRaw(v, mrFnDenom)} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="False Negatives by LLM Confidence" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H_SM + 70}>
                  <BarChart data={MR.fnConfidenceData} margin={{ top: 24, right: 10, left: 22, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis
                      dataKey="bucket"
                      interval={0}
                      height={52}
                      tick={{ fontSize: 10, fill: MUTED }}
                      tickMargin={10}
                      angle={-16}
                      textAnchor="end"
                      label={{ value: 'LLM Confidence', position: 'insideBottom', offset: -8, fill: MUTED, fontSize: 11 }}
                    />
                    <YAxis
                      width={64}
                      tick={{ fontSize: 10, fill: MUTED }}
                      label={{ value: 'No of Redacted Fields', angle: -90, position: 'insideLeft', textAnchor: 'middle', dy: 0, fill: MUTED, fontSize: 11 }}
                    />
                    <Tooltip formatter={(_v, _name, item) => [fmtPctRaw(item?.payload?.fn ?? 0, Math.max(1, MR.fn)), 'False Negatives']} />
                    <Bar isAnimationActive={false} dataKey="fn" name="FN Volume" fill={BLUE3} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey="fnLabel" position="top" offset={14} fontSize={10} fontWeight={500} fill={NAVY} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            <ChartCard title="Model F1 Drift" className="dash-chart-full">
              <ResponsiveContainer width="100%" height={CHART_H}>
                <LineChart data={MR.f1DriftMonthly} margin={{ top: 6, right: 14, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: MUTED }} />
                  <YAxis domain={[75, 100]} tick={{ fontSize: 10, fill: MUTED }} unit="%" />
                  <Tooltip formatter={(v) => [`${v}%`, 'F1']} />
                  <ReferenceLine
                    y={F1_THRESHOLD}
                    stroke={RED}
                    strokeDasharray="4 2"
                    label={{ value: 'Threshold (80%)', position: 'insideTopRight', dy: -14, fill: RED, fontSize: 11, fontWeight: 700 }}
                  />
                  <Line isAnimationActive={false} dataKey="f1" stroke={BLUE2} strokeWidth={3} dot={{ r: 5, fill: BLUE2 }} activeDot={{ r: 7, fill: BLUE1 }}>
                    <LabelList dataKey="f1" position="top" fontSize={11} fill={NAVY} formatter={(v) => `${v}%`} />
                  </Line>
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Agent Workload (completed inbox)" className="dash-chart-full">
              <div className="qa-workload-tools">
                <input
                  type="text"
                  className="dash-filter-select qa-workload-input"
                  placeholder="Search by Case ID..."
                  value={mrSearchId}
                  onChange={(e) => setMrSearchId(e.target.value)}
                />
                <select className="dash-filter-select qa-workload-input" value={mrAgentFilter} onChange={(e) => setMrAgentFilter(e.target.value)}>
                  {mrAgentOptions.map((agent) => <option key={agent} value={agent}>{agent}</option>)}
                </select>
                <span className="qa-card-subhead qa-workload-count">Showing {mrVisibleRows.length} of {MR.workloadRows.length} cases</span>
              </div>
              <div className="qa-workload-table-scroll">
                <table className="qa-workload-table">
                  <thead>
                    <tr>
                      <th>Case ID</th>
                      <th>Case Date</th>
                      <th>Agent Name</th>
                      <th>Process Time</th>
                      <th>Total Fields</th>
                      <th>Accepted</th>
                      <th>Rejected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mrVisibleRows.map((row) => {
                      return (
                        <tr key={row.caseId}>
                          <td>{row.caseId}</td>
                          <td>{row.caseDate}</td>
                          <td>{row.agent}</td>
                          <td>{fmtTime(row.processSec)}</td>
                          <td>{row.total.toLocaleString()}</td>
                          <td>{row.accepted.toLocaleString()}</td>
                          <td className={row.rejected > 0 ? 'qa-rejected-pill' : ''}>{row.rejected.toLocaleString()}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>Visible totals</td>
                      <td>{mrWorkloadTotalsVisible.total.toLocaleString()}</td>
                      <td>{mrWorkloadTotalsVisible.accepted.toLocaleString()}</td>
                      <td>{mrWorkloadTotalsVisible.rejected.toLocaleString()}</td>
                    </tr>
                    <tr>
                      <td colSpan={3}>All rows reconciliation</td>
                      <td>{MR.totalDecisions.toLocaleString()}</td>
                      <td>{MR.acceptedFields.toLocaleString()}</td>
                      <td>{MR.rejectedFields.toLocaleString()}</td>
                      <td>{MR.qaAcceptRate}% / {MR.qaOverrideRate}%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </ChartCard>
          </div>
        )
      }

      // ═══ QUALITY & REVIEW (HIL only) ═════════════════════════
      case 'quality':
        return (
          <div className="dash-tab-content">
            <SectionLabel>Confusion Metrics</SectionLabel>
            <div className="dash-kpi-row">
              <KPICard label="Precision"          value={`${prec}%`}       trend={3}  accent="blue"   />
              <KPICard label="Recall"             value={`${recall}%`}     trend={2}  accent="blue"   />
              <KPICard label="F1 Score"           value={`${f1}%`}         trend={4}  accent="blue"   />
              <KPICard label="FP Rate"            value={`${fpRate}%`}     trend={-5} accent="orange" />
              <KPICard label="FN Rate"            value={`${fnRate}%`}     trend={-2} accent="orange" />
              <KPICard label="Confidence Delta"   value="8.4%"                        accent="orange" />
              <KPICard label="Escalation Rate"    value="2.1%"             trend={-18} accent="orange" />
            </div>

            <div className="dash-chart-row">
              <ChartCard title="Confusion Matrix" style={{ flex: '0 0 auto' }}>
                <div className="dash-conf-matrix">
                  <div className="dash-conf-spacer" />
                  <div className="dash-conf-col-hdr">LLM Flagged</div>
                  <div className="dash-conf-col-hdr">LLM Kept</div>
                  <div className="dash-conf-row-hdr">Accepted</div>
                  <div className="dash-conf-cell dash-conf-tp"><span className="dash-conf-abbr">TP</span><strong className="dash-conf-num">{tp}</strong><span className="dash-conf-desc">Correct redaction</span></div>
                  <div className="dash-conf-cell dash-conf-tn"><span className="dash-conf-abbr">TN</span><strong className="dash-conf-num">{tn}</strong><span className="dash-conf-desc">Correct keep</span></div>
                  <div className="dash-conf-row-hdr">Rejected</div>
                  <div className="dash-conf-cell dash-conf-fp"><span className="dash-conf-abbr">FP</span><strong className="dash-conf-num">{fp}</strong><span className="dash-conf-desc">Over-redacted</span></div>
                  <div className="dash-conf-cell dash-conf-fn"><span className="dash-conf-abbr">FN</span><strong className="dash-conf-num">{fn}</strong><span className="dash-conf-desc">Missed</span></div>
                </div>
              </ChartCard>
              <ChartCard title="Model F1 Drift Over Time" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <LineChart data={F1_TREND} margin={{ top: 4, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis domain={[70, 100]} tick={{ fontSize: 10, fill: MUTED }} />
                    <Tooltip content={<Tip />} />
                    <ReferenceLine y={80} stroke={RED} strokeDasharray="4 2" label={{ value: '80% Threshold', fill: RED, fontSize: 9, position: 'insideTopRight' }} />
                    <Line isAnimationActive={false} dataKey="f1" name="F1 Score" stroke={BLUE2} strokeWidth={2.5} dot={{ r: 3, fill: BLUE2 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
                {f1 < 80 && <div className="dash-drift-warn">⚠ F1 below threshold — model may be degrading</div>}
              </ChartCard>
            </div>

            <SectionLabel>Human Review</SectionLabel>
            <div className="dash-kpi-row">
              <KPICard label="Cases Reviewed"         value={totalDocs}                              accent="blue"   />
              <KPICard label="Accept Rate"            value={`${100 - Math.round((fp + fn) / (tp + tn + fp + fn) * 100)}%`} trend={3} accent="blue" />
              <KPICard label="Override Rate"          value={`${Math.round((fp + fn) / (tp + tn + fp + fn) * 100 * 10) / 10}%`} trend={-5} accent="orange" />
              <KPICard label="FP Caught"              value={fp}                                     accent="orange" />
              <KPICard label="FN Added"               value={fn}                                     accent="orange" />
              <KPICard label="Avg Review / Page"      value="0.7 min"                                accent="blue"   />
              <KPICard label="Avg Review / Doc"       value="9.4 min"                                accent="blue"   />
            </div>
            <div className="dash-chart-row">
              <ChartCard title="SLA Activity" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <BarChart data={slaActivityMonthly} margin={{ top: 28, right: 8, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} allowDecimals={false} />
                    <Tooltip content={<Tip />} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar isAnimationActive={false} dataKey="hit" name="Hit" stackId="a" fill={GREEN} radius={[0, 0, 0, 0]}>
                      <LabelList dataKey="hit" position="insideTop" fill="#fff" fontSize={10} />
                    </Bar>
                    <Bar isAnimationActive={false} dataKey="missed" name="Missed" stackId="a" fill={RED} radius={[3, 3, 0, 0]}>
                      <LabelList dataKey="missed" position="top" fontSize={10} fill={NAVY} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Daily Review Decisions" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <BarChart data={reviewDaily} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} />
                    <Tooltip content={<Tip />} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar isAnimationActive={false} dataKey="accepted" name="Accepted" fill={GREEN}   stackId="a" radius={[0,0,0,0]} />
                    <Bar isAnimationActive={false} dataKey="rejected" name="Rejected" fill={RED}     stackId="a" radius={[0,0,0,0]} />
                    <Bar isAnimationActive={false} dataKey="pending"  name="Pending"  fill={ORANGE3} stackId="a" radius={[3,3,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
            <div className="dash-chart-row">
              <ChartCard title="Override Rate by PII Category" style={{ flexBasis: 'calc(33.33% - 0.67rem)', minWidth: '220px' }}>
                <ResponsiveContainer width="100%" height={CHART_H_SM}>
                  <BarChart data={OVERRIDE_BY_PII} layout="vertical" margin={{ top: 4, right: 16, left: 88, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" horizontal={false} />
                    <XAxis type="number" unit="%" tick={{ fontSize: 10, fill: MUTED }} domain={[0, 60]} />
                    <YAxis type="category" dataKey="category" tick={{ fontSize: 10, fill: MUTED }} width={86} />
                    <Tooltip content={<Tip />} />
                    <Bar isAnimationActive={false} dataKey="rate" name="Override %" fill={ORANGE1} radius={[0,3,3,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Confidence vs Override Rate" style={{ flexBasis: 'calc(33.33% - 0.67rem)', minWidth: '220px' }}>
                <ResponsiveContainer width="100%" height={CHART_H_SM}>
                  <BarChart data={confOverride} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: MUTED }} />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} unit="%" />
                    <Tooltip content={<Tip />} />
                    <Bar isAnimationActive={false} dataKey="override" name="Override %" fill={RED} radius={[3,3,0,0]}>
                      {confOverride.map((_, i) => <Cell key={i} fill={[RED, ORANGE1, BLUE3, GREEN][i]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Agent Workload" style={{ flexBasis: 'calc(33.33% - 0.67rem)', minWidth: '220px' }}>
                <ResponsiveContainer width="100%" height={CHART_H_SM}>
                  <PieChart>
                    <Pie isAnimationActive={false} data={AGENT_WORKLOAD} cx="50%" cy="45%" innerRadius={45} outerRadius={70} paddingAngle={4} dataKey="value" nameKey="name">
                      {AGENT_WORKLOAD.map((e, i) => <Cell key={i} fill={e.color} />)}
                    </Pie>
                    <Tooltip formatter={v => [`${v}%`, 'Share']} />
                    <Legend wrapperStyle={{ fontSize: 10 }} formatter={(v, e) => `${v} (${e.payload.value}%)`} />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
            <div className="dash-chart-row">
              <ChartCard title="Review Time by Agent (min / page)" className="dash-chart-half">
                <ResponsiveContainer width="100%" height={CHART_H_SM}>
                  <BarChart data={REVIEW_TIME_AGENTS} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf8" />
                    <XAxis dataKey="agent" tick={{ fontSize: 11, fill: MUTED }} />
                    <YAxis tick={{ fontSize: 10, fill: MUTED }} domain={[0, 7]} />
                    <Tooltip content={<Tip />} />
                    <Bar isAnimationActive={false} dataKey="mins" name="min/page" fill={BLUE3} radius={[3,3,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </div>
        )

      default:
        return null
    }
  }

  return (
    <div className="dash-root">
      <div className="dash-tab-bar">
        <select
          className="dash-tab-select"
          value={currentTab}
          onChange={(e) => setActiveTab(e.target.value)}
          aria-label="Select dashboard section"
        >
          {tabs.map((tab) => (
            <option key={tab.id} value={tab.id}>
              {tab.label}
            </option>
          ))}
        </select>
      </div>
      {renderTab()}
    </div>
  )
}
