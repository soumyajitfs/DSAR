import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import Dashboard from './components/Dashboard.jsx'
import Settings from './components/Settings.jsx'
import { liveDaysRemainingForPendingCase } from './pendingSlaUtils.js'

const BASE_URL = 'http://localhost:8001'
const DECISION_PAGE_SIZE = 25
const MOBILE_BREAKPOINT = 1100
const PIPELINE_STEPS = ['Ingest', 'Extract', 'Classify', 'Analyze', 'Redact']
const UNCLASSIFIED_PII_LABEL = 'Unclassified'
const HOVER_ZOOM_FACTOR = 4

const AGENT_NAME = 'Sarah Mitchell'
const AGENT_ID = 'AGT-042'

const CHAR_WIDTHS = {}
'ijl!|.,;:\'`'.split('').forEach((c) => { CHAR_WIDTHS[c] = 0.35 })
CHAR_WIDTHS['I'] = 0.40
CHAR_WIDTHS['1'] = 0.55
'ftJr()-[]{}/\\'.split('').forEach((c) => { CHAR_WIDTHS[c] = 0.55 })
'abcdeghknopqsuvxyz'.split('').forEach((c) => { CHAR_WIDTHS[c] = 0.85 })
'ABCDEFHKLNPQRSTUVXYZ'.split('').forEach((c) => { CHAR_WIDTHS[c] = 1.0 })
Object.assign(CHAR_WIDTHS, { m: 1.25, w: 1.15, M: 1.25, W: 1.35, G: 1.10, O: 1.10, D: 1.05, '@': 1.40, ' ': 0.40 })
'023456789'.split('').forEach((c) => { CHAR_WIDTHS[c] = 0.85 })
const DEFAULT_CHAR_WEIGHT = 0.85
const SPAN_PAD_CHARS = 0.5

function computeSpanBoxes(text, spans, bbox) {
  if (!text || !spans?.length) return []
  const charWeights = [...text].map((c) => CHAR_WIDTHS[c] ?? DEFAULT_CHAR_WEIGHT)
  const totalWeight = charWeights.reduce((s, w) => s + w, 0)
  if (totalWeight === 0) return []
  const boxW = bbox.x1 - bbox.x0
  if (boxW <= 0) return []
  const unitW = boxW / totalWeight
  const cumX = [bbox.x0]
  for (const w of charWeights) cumX.push(cumX[cumX.length - 1] + w * unitW)
  const padPx = unitW * SPAN_PAD_CHARS
  const result = []
  for (const span of spans) {
    let idx = text.indexOf(span)
    if (idx === -1) idx = text.toLowerCase().indexOf(span.toLowerCase())
    if (idx === -1) continue
    const x0 = Math.max(cumX[idx] - padPx, bbox.x0)
    const x1 = Math.min(cumX[idx + span.length] + padPx, bbox.x1)
    if (x1 <= x0) continue
    result.push({ x0, y0: bbox.y0, x1, y1: bbox.y1 })
  }
  return result
}

const HOVER_PREVIEW_SIZE = 180
const HOVER_PREVIEW_GAP = 16
const FIRSTSOURCE_LOGO_URL = new URL('../Firstsource-logo.png', import.meta.url).href
const SAMPLE_PDF_URL = new URL('../Sample1_AM_output.pdf', import.meta.url).href
const HIRE_PURCHASE_PDF_URL = new URL('../hire_purchase.pdf', import.meta.url).href
const SAMPLE_2_PDF_URL = '/Sample_2.pdf'
const SAMPLE_3_PDF_URL = '/Sample_3.pdf'

// ── Inbox data generators (deterministic) ────────────────────
const QA_TEAMS_LIST = ['Alpha QA', 'Beta QA', 'Gamma QA', 'Compliance QA']
const QA_REVIEWERS  = ['Maria Lopez', 'James Chen', 'Priya Sharma', 'Tom Williams', 'Anna Korhonen', 'David Kim', 'Lucy Bennett', 'Raj Patel']
const UK_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const formatUKDateShort = (d) => `${String(d.getDate()).padStart(2, '0')} ${UK_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`

// Today is 01 May 2026 (matches CLAUDE.md currentDate)
const _TODAY = new Date(2026, 4, 1)
const _addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r }
const _seed = (i) => (i * 37 + 13) % 100
const _caseSeed = (caseId) => {
  const n = parseInt((caseId || '').replace(/\D/g, '').slice(-4) || '0', 10)
  return (n * 29 + 17) % 100
}
const buildCaseLevelCompletedMetrics = (seed) => ({
  totalFields: 70 + (seed % 45),
  totalFieldsRedaction: 1200 + seed * 38,
  processingTime: `${(5.8 + (seed % 45) * 0.12).toFixed(1)} min`,
})

const INIT_PENDING_CASES = [
  { id: 'DSAR-2026-1001', channel: 'Email', requestedBy: 'Customer', action: 'Review', dateReceived: '01 May 2026', dueDate: '31 May 2026', daysRemaining: 25, submittedAt: new Date(2026, 4, 1).toISOString(), docName: 'hire_purchase.pdf', totalPages: 7 },
  { id: 'DSAR-2026-1002', channel: 'Online', requestedBy: 'CMC', action: 'Review', dateReceived: '02 May 2026', dueDate: '01 Jun 2026', daysRemaining: 26, submittedAt: new Date(2026, 4, 2).toISOString(), docName: 'Sample_3.pdf', totalPages: 2 },
  { id: 'DSAR-2026-1003', channel: 'Email', requestedBy: 'Customer', action: 'Review', dateReceived: '03 May 2026', dueDate: '02 Jun 2026', daysRemaining: 27, submittedAt: new Date(2026, 4, 3).toISOString(), docName: 'Sample_3.pdf', totalPages: 2 },
  { id: 'DSAR-2026-1004', channel: 'Online', requestedBy: 'CMC', action: 'Review', dateReceived: '04 May 2026', dueDate: '03 Jun 2026', daysRemaining: 28, submittedAt: new Date(2026, 4, 4).toISOString(), docName: 'Sample1_AM_output.pdf', totalPages: 7 },
]

// 50 completed cases over last ~60 days
// 10% manual review (i % 10 === 0) → reviewed by Sarah Mitchell, Self-Review team
// 10% QA-sampled (i % 10 === 5) → QA team review, ~1 of 5 still pending
// 80% no review (dashes)
const INIT_COMPLETED_CASES = (() => {
  const cases = []
  for (let i = 0; i < 50; i++) {
    const s = _seed(i + 100)
    const daysBack = Math.floor(i * 1.2) + 1
    const completedObj = _addDays(_TODAY, -daysBack)
    const completedDate = formatUKDateShort(completedObj)
    const caseId = `DSAR-2026-${String(835 - i).padStart(4, '0')}`
    const metrics = buildCaseLevelCompletedMetrics(_caseSeed(caseId))

    let extras = {}
    if (i % 10 === 0) {
      // Manual review
      extras = {
        sentForQa: completedDate,
        reviewed: 'Yes',
        reviewedOn: completedDate,
        reviewedBy: 'Sarah Mitchell',
        qaTeam: 'Self-Review',
      }
    } else if (i % 10 === 5) {
      // QA-sampled
      const sentObj = _addDays(completedObj, s % 3)
      const isPending = i === 5  // newest QA case still pending
      extras = {
        sentForQa: formatUKDateShort(sentObj),
        reviewed: isPending ? 'No' : 'Yes',
        reviewedOn: isPending ? '' : formatUKDateShort(_addDays(sentObj, 2 + (s % 6))),
        reviewedBy: isPending ? '' : QA_REVIEWERS[(s * 7) % QA_REVIEWERS.length],
        qaTeam:     QA_TEAMS_LIST[s % QA_TEAMS_LIST.length],
      }
    }

    cases.push({
      id: caseId,
      channel:     s % 2 === 0 ? 'Email' : 'Online',
      requestedBy: (s * 3) % 2 === 0 ? 'CMC' : 'Customer',
      completedDate,
      ...metrics,
      ...extras,
    })
  }
  return cases
})()

const getDaysChipClass = (days) => {
  if (days <= 1) return 'days-chip days-chip-red'
  if (days <= 3) return 'days-chip days-chip-amber'
  return 'days-chip days-chip-green'
}

const UK_MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }
const parseUKDate = (s) => {
  if (!s) return 0
  const [d, m, y] = s.split(' ')
  return new Date(parseInt(y, 10), UK_MONTHS[m] ?? 0, parseInt(d, 10)).getTime()
}

/** Inbox + dashboard: SLA days left from dueDate (live) or stored daysRemaining */
const pendingLiveDaysRemaining = (c) => {
  if (!c) return 0
  return liveDaysRemainingForPendingCase(c) ?? (typeof c.daysRemaining === 'number' ? c.daysRemaining : 0)
}

// ── Dummy DSAR case extras (deterministic per case ID) ──
const DSAR_REQUEST_TYPES = ['Access', 'Erasure', 'Rectification', 'Portability', 'Restriction']
const SUBMITTED_VIA_OPTS = ['Web Portal', 'Customer Service Email', 'Letter (Scanned)', 'Phone Call', 'Branch Visit']
const DOC_FILES          = ['Account_Statement.pdf', 'Loan_Application.pdf', 'Correspondence_Bundle.pdf', 'HP_Agreement.pdf', 'Agent_Notes.pdf']
const CUSTOMER_EMAILS    = ['j.smith@gmail.com', 's.patel@outlook.com', 'm.jones@hotmail.co.uk', 'r.wilson@yahoo.co.uk', 'a.brown@gmail.com']
const HANDLING_NOTES     = [
  'Customer requested all account correspondence from the past 12 months.',
  'Includes communications shared with third-party debt collection agency.',
  'Standard data subject access request — verify ID before disclosure.',
  'Customer disputes account closure date; requesting full record.',
  'Subject is requesting data shared with credit reference agencies.',
  'Erasure request — review legal retention requirements before action.',
]

const getCaseExtras = (caseItem) => {
  if (!caseItem) return null
  const idNum = parseInt((caseItem.id || '').replace(/\D/g, '').slice(-3) || '0', 10)
  const slaRem = pendingLiveDaysRemaining(caseItem)
  const priority = slaRem <= 1 ? 'Urgent'
                  : slaRem <= 3 ? 'High'
                  : 'Standard'
  return {
    requestType:   DSAR_REQUEST_TYPES[idNum % DSAR_REQUEST_TYPES.length],
    priority,
    customerRef:   `CUST-${(89000 + idNum * 7).toString().slice(-5)}`,
    customerEmail: CUSTOMER_EMAILS[idNum % CUSTOMER_EMAILS.length],
    customerPhone: `+44 77${String(100 + (idNum * 13) % 900).padStart(3, '0')} ${String(100000 + (idNum * 71) % 900000).padStart(6, '0')}`,
    submittedVia:  caseItem.channel === 'Email' ? 'Customer Service Email' : SUBMITTED_VIA_OPTS[idNum % SUBMITTED_VIA_OPTS.length],
    docName:       DOC_FILES[idNum % DOC_FILES.length],
    estPages:      4 + (idNum % 18),
    fileSize:      (1.2 + (idNum % 30) / 10).toFixed(1) + ' MB',
    idVerified:    idNum % 7 !== 0,
    consentSigned: idNum % 11 !== 0,
    notes:         HANDLING_NOTES[idNum % HANDLING_NOTES.length],
  }
}

const getConfidenceTone = (confidencePct) => {
  if (confidencePct >= 85) return 'high'
  if (confidencePct >= 65) return 'medium'
  return 'low'
}

const apiUrl = (path) => `${BASE_URL}${path}`

const getStepIndexFromAgent = (agentName = '') => {
  const value = agentName.toLowerCase()
  if (value.includes('decision') || value.includes('applicat')) return 4
  if (value.includes('redaction') || value.includes('email') || value.includes('agent notes') ||
      value.includes('hire purchase') || value.includes('government') || value.includes('tax') || value.includes('general')) return 3
  if (value.includes('classif')) return 2
  if (value.includes('ocr') || value.includes('pre-scan') || value.includes('preprocess') || value.includes('subject')) return 1
  if (value.includes('pdf') || value.includes('pipeline') || value.includes('orchestrat')) return 0
  return 0
}

const InboxIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3" width="16" height="14" rx="2"/>
    <path d="M2 8.5h4l2 2.5h4l2-2.5h4"/>
  </svg>
)

const DashboardIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor">
    <rect x="2" y="2" width="7" height="7" rx="1.5"/>
    <rect x="11" y="2" width="7" height="7" rx="1.5"/>
    <rect x="2" y="11" width="7" height="7" rx="1.5"/>
    <rect x="11" y="11" width="7" height="7" rx="1.5"/>
  </svg>
)

const AuditIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 3h7l3 3v11a1 1 0 01-1 1H5a1 1 0 01-1-1V4a1 1 0 011-1z"/>
    <path d="M12 3v3h3"/>
    <path d="M7 10h6M7 13h6M7 16h4"/>
  </svg>
)

const SettingsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M11.49 3.17c-.38-1.56-2.6-1.56-2.98 0a1.532 1.532 0 01-2.286.948c-1.372-.836-2.942.734-2.106 2.106.54.886.061 2.042-.947 2.287-1.561.379-1.561 2.6 0 2.978a1.532 1.532 0 01.947 2.287c-.836 1.372.734 2.942 2.106 2.106a1.532 1.532 0 012.287.947c.379 1.561 2.6 1.561 2.978 0a1.533 1.533 0 012.287-.947c1.372.836 2.942-.734 2.106-2.106a1.533 1.533 0 01.947-2.287c1.561-.379 1.561-2.6 0-2.978a1.532 1.532 0 01-.947-2.287c.836-1.372-.734-2.942-2.106-2.106a1.532 1.532 0 01-2.287-.947zM10 13a3 3 0 100-6 3 3 0 000 6z" clipRule="evenodd"/>
  </svg>
)

// ── Resumable-job helpers ────────────────────────────────────────
const hasActiveJob = (caseJobs) => Object.keys(caseJobs).length > 0

const getActiveJob = (caseJobs) => {
  const entries = Object.entries(caseJobs)
  return entries.length > 0 ? entries[0] : null
}

function App() {
  // ── Refs ──
  const statusEventSourceRef = useRef(null)
  const completionWatcherRef = useRef(null)
  const activeJobIdRef = useRef('')
  const currentPageRef = useRef(1)
  const lastScrolledBoxRef = useRef(null)
  const autoRunDoneRef = useRef(0)
  const runAllTargetCaseIdsRef = useRef([])
  const runAllCompletedCaseIdsRef = useRef(new Set())

  // ── Layout state ──
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [activeNav, setActiveNav] = useState('inbox')
  const [activeJobView, setActiveJobView] = useState(null)
  const [caseJobs, setCaseJobs] = useState({})
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false)
  const [isDemo, setIsDemo] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  // ── Inbox state ──
  const [pendingCases, setPendingCases] = useState(INIT_PENDING_CASES)
  const [completedCases, setCompletedCases] = useState([])
  const [inboxMode, setInboxMode] = useState('pending')
  const [inboxSortColumn, setInboxSortColumn] = useState(null)
  const [inboxSortDir, setInboxSortDir] = useState('asc')
  const [filterChannel, setFilterChannel] = useState('')
  const [filterRequestedBy, setFilterRequestedBy] = useState('')
  const [filterDueDays, setFilterDueDays] = useState('')
  const [filterAction, setFilterAction] = useState('')
  const [inboxCountsUnlocked, setInboxCountsUnlocked] = useState(false)
  /** When set, Completed inbox shows only these case IDs (last auto-redaction batch). */
  const [completedScopeIds, setCompletedScopeIds] = useState(null)
  const [caseProgress, setCaseProgress] = useState({})
  const [autoRunActive, setAutoRunActive] = useState(false)
  const [autoRunTotalCount, setAutoRunTotalCount] = useState(0)
  const [autoRunCompleteCount, setAutoRunCompleteCount] = useState(0)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [pendingRunCases, setPendingRunCases] = useState([])
  const [toastMessage, setToastMessage] = useState('')
  const [selectedCase, setSelectedCase] = useState(null)
  const [reviewDetailCase, setReviewDetailCase] = useState(null)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('')
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState('')

  // ── Summary report state ──
  const [summaryReviewTime, setSummaryReviewTime] = useState(0)
  const [summarySnapshotByCase, setSummarySnapshotByCase] = useState({})
  const [showEmailForm, setShowEmailForm] = useState(false)
  const [emailTo, setEmailTo] = useState('')
  const [emailSubject, setEmailSubject] = useState('')
  const [emailNote, setEmailNote] = useState('')

  // ── Processing state ──
  const [uiState, setUiState] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [uploadedName, setUploadedName] = useState('')
  const [uploadedFile, setUploadedFile] = useState(null)
  const [jobId, setJobId] = useState('')
  const [activePanel, setActivePanel] = useState('original')
  const [compactLayout, setCompactLayout] = useState(window.innerWidth <= MOBILE_BREAKPOINT)
  const [processingEvents, setProcessingEvents] = useState([])
  const [totalPages, setTotalPages] = useState(1)
  const [completedRedactedPages, setCompletedRedactedPages] = useState([])
  const [currentPage, setCurrentPage] = useState(1)
  const [originalImageReady, setOriginalImageReady] = useState(false)
  const [originalImageMissingByPage, setOriginalImageMissingByPage] = useState({})
  const [originalImageLoadedPages, setOriginalImageLoadedPages] = useState({})
  const [redactedImageReady, setRedactedImageReady] = useState(false)
  const [imageRefreshByPage, setImageRefreshByPage] = useState({})
  const [pageReadyNotice, setPageReadyNotice] = useState('')
  const [livePages, setLivePages] = useState({})
  const [decisionView, setDecisionView] = useState('redacted')
  const [searchValue, setSearchValue] = useState('')
  const [visibleCount, setVisibleCount] = useState(DECISION_PAGE_SIZE)
  const [selectedType, setSelectedType] = useState('__all__')
  const [originalZoom, setOriginalZoom] = useState(1)
  const [redactedZoom, setRedactedZoom] = useState(1)
  const [selectedBoxId, setSelectedBoxId] = useState(null)
  const redactedImgRef = useRef(null)
  const [redactedNatSize, setRedactedNatSize] = useState({ w: 1, h: 1 })
  const [reviewStates, setReviewStates] = useState({})
  const [reviewStatus, setReviewStatus] = useState(null)
  const [auditLoadingJobId, setAuditLoadingJobId] = useState('')
  const [auditVisitedJobIds, setAuditVisitedJobIds] = useState({})
  const [auditLastPageByCase, setAuditLastPageByCase] = useState({})
  const [auditLastViewByCase, setAuditLastViewByCase] = useState({})
  const [auditSummaryLinksByCase, setAuditSummaryLinksByCase] = useState({})
  const [runAllStatusById, setRunAllStatusById] = useState({})
  const [qaValidationReady, setQaValidationReady] = useState(false)
  const runAllTimersRef = useRef([])
  const [hoverFocus, setHoverFocus] = useState({ active: false, xPct: 50, yPct: 50, xPx: 0, yPx: 0, scrollLeft: 0, scrollTop: 0, viewportWidth: 0, viewportHeight: 0 })
  const [reviewStartTime, setReviewStartTime] = useState(null)

  // ── Derived state ──
  const selectedPageData = livePages[currentPage] ?? null
  const analysisReady = Boolean(selectedPageData) || uiState === 'complete'

  const decisions = useMemo(() =>
    (selectedPageData?.decisions ?? []).map((item) => ({
      id: `${currentPage}-${item.box_id}`,
      boxId: item.box_id,
      redact: item.redact,
      partial: item.partial,
      redactSpans: item.redact_spans ?? [],
      decision: item.partial ? 'PARTIAL' : item.redact ? 'REDACT' : 'KEEP',
      category: item.pii_type ?? (item.is_sensitive ? 'Sensitive' : 'General'),
      piiType: item.pii_type,
      text: item.text ?? '',
      reason: item.reason ?? '',
      confidence: item.confidence ?? 0,
      bbox: item.bbox ?? null,
      manualOverride: item.manual_override ?? false,
      page: currentPage,
    })),
    [currentPage, selectedPageData],
  )

  const pageClassification = selectedPageData?.classification ?? null
  const classificationConfidence = Math.round((pageClassification?.confidence ?? 0) * 100)
  const confidenceTone = getConfidenceTone(classificationConfidence)

  const filteredDecisions = useMemo(() =>
    decisions.filter((item) => {
      const matchesView = decisionView === 'all' || (decisionView === 'redacted' ? item.redact : !item.redact)
      const normalized = searchValue.trim().toLowerCase()
      const matchesSearch = !normalized || item.text.toLowerCase().includes(normalized) || item.reason.toLowerCase().includes(normalized) || item.category.toLowerCase().includes(normalized)
      return matchesView && matchesSearch
    }),
    [decisions, decisionView, searchValue],
  )

  const piiTypeSummary = useMemo(() => {
    const countsByType = new Map()
    filteredDecisions.forEach((item) => {
      const typeLabel = item.piiType ?? UNCLASSIFIED_PII_LABEL
      countsByType.set(typeLabel, (countsByType.get(typeLabel) ?? 0) + 1)
    })
    return Array.from(countsByType.entries()).map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type))
  }, [filteredDecisions])

  const selectedTypeDecisions = useMemo(
    () => (selectedType === '__all__' ? filteredDecisions : selectedType ? filteredDecisions.filter((item) => (item.piiType ?? UNCLASSIFIED_PII_LABEL) === selectedType) : []),
    [filteredDecisions, selectedType],
  )
  const visibleSelectedTypeDecisions = useMemo(() => selectedTypeDecisions.slice(0, visibleCount), [selectedTypeDecisions, visibleCount])

  const totalFields = selectedPageData?.total_boxes ?? decisions.length
  const redactedCount = selectedPageData?.redacted_count ?? decisions.filter((item) => item.redact).length
  const keptCount = Math.max(0, totalFields - redactedCount)

  const currentProcessingPage = processingEvents.length > 0 ? processingEvents[processingEvents.length - 1].page || 1 : 1
  const hasCurrentPageRedacted = completedRedactedPages.includes(currentPage) || uiState === 'complete'
  const processingPageValue = Math.min(Math.max(1, currentProcessingPage), Math.max(1, totalPages))
  const processingPagePercent = Math.round((processingPageValue / Math.max(1, totalPages)) * 100)
  const agentTimeline = useMemo(() => processingEvents.filter((item) => item.type === 'agent_update' && item.agent).map((item) => item.agent), [processingEvents])
  const visibleProcessAgents = useMemo(() => [...new Set(agentTimeline)], [agentTimeline])
  const currentProcessAgent = agentTimeline.length > 0 ? agentTimeline[agentTimeline.length - 1] : ''

  const currentPageImageVersion = imageRefreshByPage[currentPage] ?? 0
  const originalImageUrl = jobId ? `${apiUrl(`/api/pages/${jobId}/${currentPage}/original`)}?v=${currentPageImageVersion}` : ''
  const redactedRefreshKey = livePages[currentPage]?._refreshKey ?? currentPageImageVersion
  const redactedImageUrl = jobId ? `${apiUrl(`/api/pages/${jobId}/${currentPage}/redacted`)}?t=${redactedRefreshKey}` : ''
  const originalUnavailable = Boolean(originalImageMissingByPage[currentPage])
  const previewImageSrc = originalUnavailable ? redactedImageUrl : originalImageUrl
  const canRenderPreviewImage = originalImageReady || redactedImageReady || originalUnavailable

  const currentStepIndex = useMemo(() => {
    for (let idx = processingEvents.length - 1; idx >= 0; idx -= 1) {
      const event = processingEvents[idx]
      if (event.type === 'complete' || event.type === 'page_complete') return 4
      if (event.type === 'agent_update') return getStepIndexFromAgent(event.agent)
    }
    return 0
  }, [processingEvents])

  const currentPageReviewCounts = useMemo(() => {
    const states = reviewStates[currentPage] ?? {}
    const counts = { pending: 0, accepted: 0, rejected: 0, total: 0 }
    for (const d of decisions) {
      const st = states[d.boxId]
      if (!st) continue
      const matchesView = decisionView === 'all' || (decisionView === 'redacted' ? d.redact : !d.redact)
      if (!matchesView) continue
      counts[st] = (counts[st] ?? 0) + 1
      counts.total++
    }
    return counts
  }, [reviewStates, currentPage, decisions, decisionView])

  const allPagesReviewed = useMemo(() => reviewStatus?.all_reviewed === true, [reviewStatus])

  const overlayBoxes = useMemo(() => {
    const pageReview = reviewStates[currentPage] ?? {}
    const result = []
    for (const d of decisions) {
      if (!d.bbox) continue
      const reviewState = pageReview[d.boxId] ?? 'pending'
      const isRedactEligible = d.redact && d.confidence > 0.7
      if (!d.redact && reviewState === 'rejected') { result.push({ ...d, overlayType: 'accepted' }); continue }
      if (!isRedactEligible) { result.push({ ...d, overlayType: 'ghost' }); continue }
      if (d.partial && d.redactSpans.length > 0) {
        const spanBoxes = computeSpanBoxes(d.text, d.redactSpans, d.bbox)
        if (spanBoxes.length > 0) {
          if (reviewState === 'pending') result.push({ ...d, overlayType: 'partial-border', isFullBox: true })
          spanBoxes.forEach((sb, idx) => result.push({ ...d, bbox: sb, overlayType: reviewState, key: `${d.boxId}-span-${idx}`, isSpanBox: true }))
        } else { result.push({ ...d, overlayType: reviewState }) }
      } else { result.push({ ...d, overlayType: reviewState }) }
    }
    return result
  }, [decisions, reviewStates, currentPage])

  // ── Effects ──
  useEffect(() => {
    const onResize = () => setCompactLayout(window.innerWidth <= MOBILE_BREAKPOINT)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    return () => {
      statusEventSourceRef.current?.close()
      if (completionWatcherRef.current) window.clearInterval(completionWatcherRef.current)
      runAllTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
      runAllTimersRef.current = []
    }
  }, [])

  useEffect(() => {
    if (!autoRunActive) return
    const targetIds = runAllTargetCaseIdsRef.current
    if (!targetIds.length) return
    const completed = new Set(runAllCompletedCaseIdsRef.current)
    let changed = false
    targetIds.forEach((caseId) => {
      if (completed.has(caseId)) return
      const status = caseJobs[caseId]?.status
      if (status === 'ready' || status === 'summary' || status === 'error') {
        completed.add(caseId)
        changed = true
      }
    })
    if (!changed) return
    runAllCompletedCaseIdsRef.current = completed
    setAutoRunCompleteCount(completed.size)
    if (completed.size >= targetIds.length) {
      setAutoRunActive(false)
      setQaValidationReady(true)
      runAllTargetCaseIdsRef.current = []
      runAllCompletedCaseIdsRef.current = new Set()
    }
  }, [autoRunActive, caseJobs])

  useEffect(() => {
    if (uiState === 'complete' && jobId) {
      if (!reviewStartTime) setReviewStartTime(Date.now())
      fetchReviewStatus()
    }
  }, [uiState, jobId])

  useEffect(() => { setVisibleCount(DECISION_PAGE_SIZE) }, [decisionView, searchValue, selectedType])

  useEffect(() => {
    if (selectedBoxId === null) { lastScrolledBoxRef.current = null; return }
    const timer = setTimeout(() => setSelectedBoxId(null), 10000)
    return () => clearTimeout(timer)
  }, [selectedBoxId])

  useEffect(() => {
    if (selectedBoxId === null) return
    if (lastScrolledBoxRef.current === selectedBoxId) return
    lastScrolledBoxRef.current = selectedBoxId
    const cardIndex = selectedTypeDecisions.findIndex((d) => d.boxId === selectedBoxId)
    if (cardIndex >= 0 && cardIndex >= visibleCount) setVisibleCount(cardIndex + DECISION_PAGE_SIZE)
    requestAnimationFrame(() => {
      const card = document.querySelector(`.decision-card[data-box-id="${selectedBoxId}"]`)
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.classList.add('decision-card-pulse'); setTimeout(() => card.classList.remove('decision-card-pulse'), 1200) }
      const overlay = document.querySelector(`[data-overlay-box-id="${selectedBoxId}"]:not(.review-overlay-partial-border)`) || document.querySelector(`[data-overlay-box-id="${selectedBoxId}"]`)
      if (overlay) { overlay.scrollIntoView({ behavior: 'smooth', block: 'center' }); overlay.classList.add('review-overlay-pulse'); setTimeout(() => overlay.classList.remove('review-overlay-pulse'), 1200) }
    })
  }, [selectedBoxId])

  useEffect(() => { setSelectedType('__all__') }, [currentPage, jobId])

  useEffect(() => {
    if (!selectedType || selectedType === '__all__') return
    if (!piiTypeSummary.some((item) => item.type === selectedType)) setSelectedType(null)
  }, [piiTypeSummary, selectedType])

  useEffect(() => {
    setOriginalImageReady(Boolean(originalImageLoadedPages[`${jobId}-${currentPage}`]))
    setOriginalImageMissingByPage((prev) => ({ ...prev, [currentPage]: false }))
    setHoverFocus((prev) => ({ ...prev, active: false }))
    lastScrolledBoxRef.current = null
  }, [jobId, currentPage, originalImageLoadedPages])

  useEffect(() => { setRedactedImageReady(false); setHoverFocus((prev) => ({ ...prev, active: false })) }, [jobId, currentPage])

  useEffect(() => { currentPageRef.current = currentPage }, [currentPage])

  useEffect(() => {
    if (selectedCase?.channel !== 'Audit') return
    if (!selectedCase?.id) return
    setAuditLastPageByCase((prev) => ({ ...prev, [selectedCase.id]: currentPage }))
  }, [selectedCase, currentPage])

  useEffect(() => {
    if (selectedCase?.channel !== 'Audit') return
    if (!selectedCase?.id) return
    setAuditLastViewByCase((prev) => ({ ...prev, [selectedCase.id]: showSummary ? 'summary' : 'redaction' }))
  }, [selectedCase, showSummary])

  useEffect(() => { if (pageReadyNotice.startsWith(`Page ${currentPage} `)) setPageReadyNotice('') }, [currentPage, pageReadyNotice])

  useEffect(() => {
    if (!pageReadyNotice) return
    const timer = window.setTimeout(() => setPageReadyNotice(''), 10000)
    return () => window.clearTimeout(timer)
  }, [pageReadyNotice])

  useEffect(() => {
    if (!jobId || uiState === 'processing') return
    const fetchDecisions = async () => {
      try {
        const res = await fetch(apiUrl(`/api/pages/${jobId}/${currentPage}/decisions`))
        if (!res.ok) return
        const data = await res.json()
        setLivePages((prev) => ({ ...prev, [currentPage]: { ...prev[currentPage], decisions: data.decisions } }))
        if (data.review_states) setReviewStates((prev) => ({ ...prev, [currentPage]: data.review_states }))
      } catch { /* silent */ }
    }
    fetchDecisions()
  }, [jobId, currentPage, uiState])

  // ── Processing functions ──
  const closeStatusStream = () => { statusEventSourceRef.current?.close(); statusEventSourceRef.current = null }
  const stopCompletionWatcher = () => { if (completionWatcherRef.current) { window.clearInterval(completionWatcherRef.current); completionWatcherRef.current = null } }

  const fetchResults = async (nextJobId) => {
    const response = await fetch(apiUrl(`/api/results/${nextJobId}`))
    if (!response.ok) throw new Error(`Results fetch failed (${response.status})`)
    return response.json()
  }

  const applyResults = (data, markAllComplete = false) => {
    if (!data) return
    const mergedPages = {}
    const pageNumbers = []
    ;(data.pages ?? []).forEach((page) => {
      if (typeof page.page_number === 'number') { mergedPages[page.page_number] = page; pageNumbers.push(page.page_number) }
    })
    setLivePages((prev) => ({ ...prev, ...mergedPages }))
    if (pageNumbers.length > 0) {
      setImageRefreshByPage((prev) => { const next = { ...prev }; pageNumbers.forEach((n) => { next[n] = (next[n] ?? 0) + 1 }); return next })
    }
    if (typeof data.total_pages === 'number' && data.total_pages > 0) {
      setTotalPages(data.total_pages)
      if (markAllComplete || data.status === 'complete') {
        setCompletedRedactedPages(Array.from({ length: data.total_pages }, (_, idx) => idx + 1))
      } else if (pageNumbers.length > 0) {
        setCompletedRedactedPages((prev) => [...new Set([...prev, ...pageNumbers])].sort((a, b) => a - b))
      }
    } else if (pageNumbers.length > 0) {
      setCompletedRedactedPages((prev) => [...new Set([...prev, ...pageNumbers])].sort((a, b) => a - b))
    }
  }

  const updateCaseJob = (caseId, mutator) => {
    if (!caseId) return
    setCaseJobs((prev) => {
      const cur = prev[caseId]
      if (!cur) return prev
      const next = mutator({ ...cur })
      return { ...prev, [caseId]: next }
    })
  }

  const startCompletionWatcher = (nextJobId, caseId) => {
    stopCompletionWatcher()
    completionWatcherRef.current = window.setInterval(async () => {
      try {
        const data = await fetchResults(nextJobId)
        if (activeJobIdRef.current !== nextJobId) return
        if (Array.isArray(data.pages) && data.pages.length > 0) applyResults(data, false)
        else if (typeof data.total_pages === 'number' && data.total_pages > 0) setTotalPages(data.total_pages)
        if (typeof data.total_pages === 'number' && data.total_pages > 0) {
          updateCaseJob(caseId, (j) => ({ ...j, totalPages: data.total_pages }))
        }
        if (data.status === 'complete') {
          stopCompletionWatcher(); closeStatusStream(); setUiState('complete'); applyResults(data, true)
          updateCaseJob(caseId, (j) => ({ ...j, status: 'ready', currentPage: data.total_pages || j.currentPage }))
        }
        else if (data.status === 'error') {
          stopCompletionWatcher(); closeStatusStream(); setUiState('error'); setErrorMessage(data.error || 'Processing failed.')
          updateCaseJob(caseId, (j) => ({ ...j, status: 'error', errorMessage: data.error || 'Processing failed.' }))
        }
      } catch { /* keep watcher alive */ }
    }, 3000)
  }

  const openStatusStream = (nextJobId, caseId) => {
    closeStatusStream()
    const es = new EventSource(apiUrl(`/api/status/${nextJobId}`))
    statusEventSourceRef.current = es
    es.onmessage = (event) => {
      if (activeJobIdRef.current !== nextJobId || !event.data) return
      let payload
      try { payload = JSON.parse(event.data) } catch { return }
      setProcessingEvents((prev) => [...prev, { ...payload, timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }])
      if (typeof payload.total_pages === 'number' && payload.total_pages > 0) setTotalPages(payload.total_pages)
      // Mirror progress into caseJobs so the inbox row stays current even when the user has nav'd away
      updateCaseJob(caseId, (j) => {
        const next = { ...j }
        if (typeof payload.total_pages === 'number' && payload.total_pages > 0) next.totalPages = payload.total_pages
        if (typeof payload.page === 'number' && payload.page > 0) next.currentPage = payload.page
        return next
      })
      if (payload.type === 'page_complete' && typeof payload.page === 'number') {
        setCompletedRedactedPages((prev) => prev.includes(payload.page) ? prev : [...prev, payload.page].sort((a, b) => a - b))
        setLivePages((prev) => ({
          ...prev,
          [payload.page]: { page_number: payload.page, classification: payload.classification ?? null, decisions: payload.decisions ?? [], redacted_count: payload.redacted_count ?? 0, total_boxes: payload.total_boxes ?? 0, llm_usage: payload.llm_usage ?? null, page_timing: payload.page_timing ?? null },
        }))
        const initialReviewStates = {}
        ;(payload.decisions ?? []).forEach((d) => { if (typeof d.box_id === 'number') initialReviewStates[d.box_id] = 'pending' })
        setReviewStates((prev) => ({ ...prev, [payload.page]: initialReviewStates }))
        if (payload.page === currentPageRef.current) setRedactedImageReady(false)
        else setPageReadyNotice(`Page ${payload.page} redaction analysis is ready to view.`)
        setImageRefreshByPage((prev) => ({ ...prev, [payload.page]: (prev[payload.page] ?? 0) + 1 }))
        updateCaseJob(caseId, (j) => ({ ...j, currentPage: payload.page }))
      }
      if (payload.type === 'complete') {
        setUiState('complete'); stopCompletionWatcher(); closeStatusStream()
        fetchResults(nextJobId).then((data) => { if (activeJobIdRef.current !== nextJobId) return; applyResults(data) }).catch(() => {})
        updateCaseJob(caseId, (j) => ({ ...j, status: 'ready' }))
      }
      if (payload.type === 'error') {
        setUiState('error'); setErrorMessage(payload.message || 'Processing failed.'); stopCompletionWatcher(); closeStatusStream()
        updateCaseJob(caseId, (j) => ({ ...j, status: 'error', errorMessage: payload.message || 'Processing failed.' }))
      }
    }
    es.onerror = () => {}
  }

  const startUploadForFile = async (file, caseId = null) => {
    if (!file) return
    const name = file.name.toLowerCase()
    const isPdf = name.endsWith('.pdf')
    const isImage = file.type.startsWith('image/')
    setErrorMessage('')
    setUploadedName(file.name)
    setUploadedFile(file)
    if (!isPdf && !isImage) { setUiState('error'); setErrorMessage('Unsupported file type.'); return }
    try {
      const previousJobId = jobId
      closeStatusStream(); stopCompletionWatcher()
      activeJobIdRef.current = ''
      setUiState('processing'); setProcessingEvents([]); setJobId(''); setTotalPages(1)
      setCompletedRedactedPages([]); setCurrentPage(1); setOriginalImageReady(false)
      setOriginalImageLoadedPages({}); setRedactedImageReady(false); setImageRefreshByPage({})
      setOriginalImageMissingByPage({})
      setSelectedBoxId(null); setOriginalZoom(1); setRedactedZoom(1); setPageReadyNotice('')
      setLivePages({}); setReviewStates({}); setReviewStatus(null); setReviewStartTime(null)
      if (previousJobId) await fetch(apiUrl(`/api/jobs/${previousJobId}`), { method: 'DELETE' }).catch(() => {})
      const form = new FormData()
      form.append('file', file)
      const uploadResponse = await fetch(apiUrl('/api/upload'), { method: 'POST', body: form })
      if (!uploadResponse.ok) throw new Error(`Upload failed (${uploadResponse.status})`)
      const uploadData = await uploadResponse.json()
      const nextJobId = uploadData.job_id
      activeJobIdRef.current = nextJobId
      setJobId(nextJobId)
      setUploadedName(uploadData.filename ?? file.name)
      startCompletionWatcher(nextJobId, caseId)
      openStatusStream(nextJobId, caseId)
      // Patch the transient caseJobs entry created in handleManualReview with the real jobId
      if (caseId) {
        setCaseJobs((prev) => {
          if (!prev[caseId]) return prev
          return { ...prev, [caseId]: { ...prev[caseId], jobId: nextJobId } }
        })
      }
    } catch (error) {
      setUiState('error')
      setErrorMessage(error instanceof Error ? error.message : 'Upload failed.')
      // Mark the transient entry as errored so the inbox row can show Retry
      if (caseId) {
        setCaseJobs((prev) => {
          if (!prev[caseId]) return prev
          return { ...prev, [caseId]: { ...prev[caseId], status: 'error', errorMessage: error instanceof Error ? error.message : 'Upload failed.' } }
        })
      }
    }
  }

  const rerunAnalysis = async () => {
    if (!uploadedFile) { setUiState('error'); setErrorMessage('No previous file found.'); return }
    await startUploadForFile(uploadedFile, selectedCase?.id ?? null)
  }

  const clearAll = () => {
    closeStatusStream(); stopCompletionWatcher()
    const previousJobId = activeJobIdRef.current || jobId
    activeJobIdRef.current = ''
    if (previousJobId && selectedCase?.channel !== 'Audit') fetch(apiUrl(`/api/jobs/${previousJobId}`), { method: 'DELETE' }).catch(() => {})
    setErrorMessage(''); setUploadedName(''); setUploadedFile(null); setJobId(''); setUiState('idle')
    setProcessingEvents([]); setCompletedRedactedPages([]); setActivePanel('original')
    setDecisionView('redacted'); setSearchValue(''); setSelectedType('__all__'); setVisibleCount(DECISION_PAGE_SIZE)
    setCurrentPage(1); setOriginalImageReady(false); setOriginalImageLoadedPages({}); setRedactedImageReady(false)
    setImageRefreshByPage({}); setSelectedBoxId(null); setOriginalZoom(1); setRedactedZoom(1)
    setOriginalImageMissingByPage({})
    setPageReadyNotice(''); setTotalPages(1); setLivePages({}); setReviewStates({}); setReviewStatus(null)
    if (selectedCase) {
      setCaseJobs((prev) => {
        if (!prev[selectedCase.id]) return prev
        const next = { ...prev }
        delete next[selectedCase.id]
        return next
      })
    }
    setActiveJobView(null); setIsDemo(false); setShowSummary(false); setActiveNav('inbox'); setSelectedCase(null); setReviewStartTime(null)
  }

  const retryFromError = () => { setErrorMessage(''); setUiState('idle') }
  const loadAuditJob = async (auditRow) => {
    if (!auditRow?.job_id || !auditRow?.audit_row_id) return
    const resumePage = auditLastPageByCase[auditRow.audit_row_id] || 1
    const resumeView = auditLastViewByCase[auditRow.audit_row_id] || 'redaction'
    setAuditLoadingJobId(auditRow.audit_row_id)
    setAuditVisitedJobIds((prev) => ({ ...prev, [auditRow.audit_row_id]: true }))

    // Navigate immediately so user doesn't feel click lag.
    const syntheticCase = {
      id: auditRow.audit_row_id,
      channel: 'Audit',
      requestedBy: 'Saved Job',
      dateReceived: '—',
      dueDate: null,
      daysRemaining: 0,
    }
    setSelectedCase(syntheticCase)
    setActiveJobView(auditRow.audit_row_id)
    setIsDemo(true)
    setShowSummary(resumeView === 'summary')

    closeStatusStream(); stopCompletionWatcher()
    activeJobIdRef.current = ''
    setProcessingEvents([]); setCompletedRedactedPages([]); setCurrentPage(resumePage)
    setOriginalImageReady(false); setOriginalImageLoadedPages({}); setRedactedImageReady(false)
    setImageRefreshByPage({}); setSelectedBoxId(null); setOriginalZoom(1); setRedactedZoom(1)
    setPageReadyNotice(''); setLivePages({}); setReviewStates({}); setReviewStatus(null)
    setErrorMessage('')

    try {
      const data = await fetchResults(auditRow.job_id)
      activeJobIdRef.current = auditRow.job_id
      setJobId(auditRow.job_id)
      setUploadedName(auditRow.filename || data.filename || auditRow.job_id)
      setUploadedFile(null)

      applyResults(data, true)
      const initialStates = {}
      ;(data.pages ?? []).forEach((page) => {
        initialStates[page.page_number] = page.review_states ?? {}
      })
      setReviewStates(initialStates)
      const total = typeof data.total_pages === 'number' && data.total_pages > 0 ? data.total_pages : 1
      const clampedResumePage = Math.min(Math.max(1, resumePage), total)
      setCurrentPage(clampedResumePage)
      setReviewStartTime(Date.now())
      setUiState('complete')
      setIsDemo(true)
    } catch (e) {
      setUiState('error')
      setErrorMessage(e instanceof Error ? e.message : 'Failed to load saved job')
    } finally {
      setAuditLoadingJobId('')
    }
  }
  const openDownload = () => { if (!jobId || uiState !== 'complete') return; window.open(apiUrl(`/api/download/${jobId}/pdf`), '_blank', 'noopener,noreferrer') }
  const openDownloadOriginal = () => { if (!jobId || uiState !== 'complete') return; window.open(apiUrl(`/api/download/${jobId}/original`), '_blank', 'noopener,noreferrer') }

  const updateHoverFocus = (event) => {
    const container = event.currentTarget
    const rect = container.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const localX = event.clientX - rect.left
    const localY = event.clientY - rect.top
    setHoverFocus({ active: true, xPct: Math.min(100, Math.max(0, (localX / rect.width) * 100)), yPct: Math.min(100, Math.max(0, (localY / rect.height) * 100)), xPx: container.scrollLeft + localX, yPx: container.scrollTop + localY, scrollLeft: container.scrollLeft, scrollTop: container.scrollTop, viewportWidth: container.clientWidth, viewportHeight: container.clientHeight })
  }
  const clearHoverFocus = () => setHoverFocus((prev) => ({ ...prev, active: false }))

  const getBoxReviewState = (boxId) => reviewStates[currentPage]?.[boxId] ?? null

  const fetchReviewStatus = async () => {
    if (!jobId) return
    try {
      const res = await fetch(apiUrl(`/api/jobs/${jobId}/review-status`))
      if (!res.ok) return
      setReviewStatus(await res.json())
    } catch { /* silent */ }
  }

  const reviewBox = async (boxId, action) => {
    if (!jobId) return
    setReviewStates((prev) => ({ ...prev, [currentPage]: { ...prev[currentPage], [boxId]: action === 'accept' ? 'accepted' : action === 'reject' ? 'rejected' : 'pending' } }))
    fetch(apiUrl(`/api/pages/${jobId}/${currentPage}/review`), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([{ box_id: boxId, action }]) })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => { if (data?.review_states) setReviewStates((prev) => ({ ...prev, [currentPage]: data.review_states })); fetchReviewStatus() })
      .catch(() => {})
  }

  const bulkReview = async (action) => {
    if (!jobId) return
    const targetState = action === 'accept' ? 'accepted' : 'rejected'
    const filteredBoxIds = new Set(decisions.filter((d) => decisionView === 'all' || (decisionView === 'redacted' ? d.redact : !d.redact)).map((d) => d.boxId))
    setReviewStates((prev) => {
      const pageStates = { ...prev[currentPage] }
      for (const bid of Object.keys(pageStates)) { if (pageStates[bid] === 'pending' && filteredBoxIds.has(Number(bid))) pageStates[bid] = targetState }
      return { ...prev, [currentPage]: pageStates }
    })
    const pendingStates = reviewStates[currentPage] ?? {}
    const scopedBoxIds = [...filteredBoxIds].filter((bid) => pendingStates[bid] === 'pending')
    fetch(apiUrl(`/api/pages/${jobId}/${currentPage}/review`), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(scopedBoxIds.map((bid) => ({ box_id: bid, action }))) })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => { if (data?.review_states) setReviewStates((prev) => ({ ...prev, [currentPage]: data.review_states })); fetchReviewStatus() })
      .catch(() => {})
  }

  const resetPageReview = async () => {
    if (!jobId) return
    setReviewStates((prev) => { const p = { ...prev[currentPage] }; for (const bid of Object.keys(p)) p[bid] = 'pending'; return { ...prev, [currentPage]: p } })
    fetch(apiUrl(`/api/pages/${jobId}/${currentPage}/decisions/reset`), { method: 'POST' })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (data) {
          const newStates = {}
          ;(data.decisions ?? []).forEach((d) => { if (typeof d.box_id === 'number') newStates[d.box_id] = 'pending' })
          setReviewStates((prev) => ({ ...prev, [currentPage]: newStates }))
          setLivePages((prev) => ({ ...prev, [currentPage]: { ...prev[currentPage], decisions: data.decisions, redacted_count: data.redacted_count, total_boxes: data.total_boxes } }))
        }
        fetchReviewStatus()
      })
      .catch(() => {})
  }

  const getHoverPreviewPositionStyle = () => {
    const minLeft = hoverFocus.scrollLeft; const maxLeft = Math.max(minLeft, hoverFocus.scrollLeft + hoverFocus.viewportWidth - HOVER_PREVIEW_SIZE)
    const minTop = hoverFocus.scrollTop; const maxTop = Math.max(minTop, hoverFocus.scrollTop + hoverFocus.viewportHeight - HOVER_PREVIEW_SIZE)
    let left = hoverFocus.xPx + HOVER_PREVIEW_GAP; if (left > maxLeft) left = hoverFocus.xPx - HOVER_PREVIEW_SIZE - HOVER_PREVIEW_GAP
    left = Math.min(maxLeft, Math.max(minLeft, left))
    let top = hoverFocus.yPx + HOVER_PREVIEW_GAP; if (top > maxTop) top = hoverFocus.yPx - HOVER_PREVIEW_SIZE - HOVER_PREVIEW_GAP
    top = Math.min(maxTop, Math.max(minTop, top))
    return { left: `${left}px`, top: `${top}px` }
  }

  // ── Inbox / Auto-run functions ──
  const showToastMsg = (msg) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(''), 5000)
  }

  const getSamplePdfForCase = (caseItem) => {
    const name = caseItem?.docName || ''
    if (name === 'hire_purchase.pdf') return HIRE_PURCHASE_PDF_URL
    if (name === 'Sample_2.pdf') return SAMPLE_2_PDF_URL
    if (name === 'Sample_3.pdf') return SAMPLE_3_PDF_URL
    return SAMPLE_PDF_URL
  }

  const openPdfPreview = (caseItem) => {
    setPdfPreviewUrl(getSamplePdfForCase(caseItem))
    setPdfPreviewTitle(caseItem?.docName || caseItem?.id || 'Document Preview')
  }

  const getFilteredPendingCases = () =>
    pendingCases.filter((c) => {
      if (filterChannel && c.channel !== filterChannel) return false
      if (filterRequestedBy && c.requestedBy !== filterRequestedBy) return false
      if (filterDueDays && pendingLiveDaysRemaining(c) > parseInt(filterDueDays)) return false
      if (filterAction && c.action !== filterAction) return false
      return true
    })

  const runBatchCases = (rows) => {
    if (autoRunActive || rows.length === 0) return
    setAuditVisitedJobIds({})
    runAllTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
    runAllTimersRef.current = []
    runAllTargetCaseIdsRef.current = rows.map((r) => r.id)
    runAllCompletedCaseIdsRef.current = new Set()
    setAutoRunTotalCount(rows.length)
    setAutoRunCompleteCount(0)
    setQaValidationReady(false)
    setAutoRunActive(true)
    setCaseProgress({})
    setCaseJobs((prev) => {
      const next = { ...prev }
      rows.forEach((row, idx) => {
        next[row.id] = {
          ...(next[row.id] || {}),
          status: 'processing',
          currentPage: idx === 0 ? 1 : 0,
          totalPages: row.totalPages || 0,
          startedAt: Date.now(),
        }
      })
      return next
    })

    const startRunAllBackendCase = async (caseItem, { openLiveView = false } = {}) => {
      try {
        const staticCaseConfig = {
          'DSAR-2026-1002': { delayMs: 30000, filename: 'sample_3.pdf' },
          'DSAR-2026-1003': { delayMs: 45000, filename: 'sample_3.pdf' },
          'DSAR-2026-1004': { delayMs: 60000, filename: 'sample1_am_output.pdf' },
        }
        const staticConfig = staticCaseConfig[caseItem.id]
        if (staticConfig) {
          const savedRes = await fetch(apiUrl('/api/jobs/saved/all'))
          if (!savedRes.ok) throw new Error(`Saved jobs fetch failed (${savedRes.status})`)
          const savedData = await savedRes.json()
          const savedJobs = Array.isArray(savedData?.saved_jobs) ? savedData.saved_jobs : []
          const staticSample = savedJobs.find((j) => (j?.filename || '').toLowerCase() === staticConfig.filename)
          if (!staticSample?.job_id) throw new Error(`No static ${staticConfig.filename} saved job found`)

          const timerId = window.setTimeout(() => {
            setCaseJobs((prev) => {
              if (!prev[caseItem.id]) return prev
              return {
                ...prev,
                [caseItem.id]: {
                  ...prev[caseItem.id],
                  status: 'ready',
                  jobId: staticSample.job_id,
                  totalPages: staticSample.total_pages || prev[caseItem.id].totalPages || 2,
                  currentPage: 1,
                },
              }
            })
          }, staticConfig.delayMs)
          runAllTimersRef.current.push(timerId)
          return
        }

        const response = await fetch(getSamplePdfForCase(caseItem))
        if (!response.ok) throw new Error('Could not load sample')
        const blob = await response.blob()
        const file = new File([blob], caseItem.docName || 'sample.pdf', { type: 'application/pdf' })

        if (openLiveView) {
          setSelectedCase(caseItem)
          setActiveJobView(caseItem.id)
          setIsDemo(true)
          setShowSummary(false)
          setActiveNav('inbox')
          await startUploadForFile(file, caseItem.id)
          return
        }

        const form = new FormData()
        form.append('file', file)
        const uploadResponse = await fetch(apiUrl('/api/upload'), { method: 'POST', body: form })
        if (!uploadResponse.ok) throw new Error(`Upload failed (${uploadResponse.status})`)
        const uploadData = await uploadResponse.json()
        const nextJobId = uploadData.job_id

        setCaseJobs((prev) => {
          if (!prev[caseItem.id]) return prev
          return { ...prev, [caseItem.id]: { ...prev[caseItem.id], jobId: nextJobId } }
        })

        const pollId = window.setInterval(async () => {
          try {
            const res = await fetch(apiUrl(`/api/results/${nextJobId}`))
            if (!res.ok) return
            const data = await res.json()
            const pages = Array.isArray(data.pages) ? data.pages : []
            const currentPage = pages.reduce((max, p) => Math.max(max, p?.page_number || 0), 0)
            const total = (typeof data.total_pages === 'number' && data.total_pages > 0) ? data.total_pages : (caseItem.totalPages || 0)
            const nextStatus = data.status === 'complete'
              ? 'ready'
              : data.status === 'error'
                ? 'error'
                : 'processing'

            setCaseJobs((prev) => {
              if (!prev[caseItem.id]) return prev
              return {
                ...prev,
                [caseItem.id]: {
                  ...prev[caseItem.id],
                  currentPage: currentPage || prev[caseItem.id].currentPage || 0,
                  totalPages: total,
                  status: nextStatus,
                  errorMessage: data.error || prev[caseItem.id].errorMessage,
                },
              }
            })

            if (data.status === 'complete' || data.status === 'error') {
              window.clearInterval(pollId)
            }
          } catch {
            // keep polling
          }
        }, 2500)
        runAllTimersRef.current.push(pollId)
      } catch (error) {
        setCaseJobs((prev) => {
          if (!prev[caseItem.id]) return prev
          return {
            ...prev,
            [caseItem.id]: {
              ...prev[caseItem.id],
              status: 'error',
              errorMessage: error instanceof Error ? error.message : 'Processing failed.',
            },
          }
        })
      }
    }

    ;(async () => {
      rows.forEach((caseItem) => { startRunAllBackendCase(caseItem) })
    })()
  }

  const handleRunAll = () => {
    const rows = pendingCases.slice(0, 4)
    if (rows.length !== 4) return
    runBatchCases(rows)
  }

  const handleRunWithFilters = () => {
    if (autoRunActive) return
    const hasActiveFilters = Boolean(filterChannel || filterRequestedBy || filterDueDays || filterAction)
    if (!hasActiveFilters) return
    const filtered = getFilteredPendingCases()
    if (filtered.length === 0) return
    runBatchCases(filtered)
  }

  const openCase = (caseItem, target = 'redaction') => {
    setSelectedCase(caseItem)
    setActiveJobView(caseItem.id)
    setShowSummary(target === 'summary')
    setIsDemo(target !== 'summary')
    setActiveNav('inbox')
  }

  const loadCaseJobForReview = async (caseItem) => {
    if (!caseItem) return
    const staticReviewFilenameByCase = {
      'DSAR-2026-1002': 'sample_3.pdf',
      'DSAR-2026-1003': 'sample_3.pdf',
      'DSAR-2026-1004': 'sample1_am_output.pdf',
    }
    const staticReviewFilename = staticReviewFilenameByCase[caseItem.id]

    if (staticReviewFilename) {
      try {
        const savedRes = await fetch(apiUrl('/api/jobs/saved/all'))
        if (!savedRes.ok) throw new Error(`Saved jobs fetch failed (${savedRes.status})`)
        const savedData = await savedRes.json()
        const savedJobs = Array.isArray(savedData?.saved_jobs) ? savedData.saved_jobs : []
        const staticSample = savedJobs.find((j) => (j?.filename || '').toLowerCase() === staticReviewFilename)
        if (!staticSample?.job_id) throw new Error(`No static ${staticReviewFilename} snapshot found`)

        setSelectedCase(caseItem)
        setActiveJobView(caseItem.id)
        setIsDemo(true)
        setShowSummary(false)
        setActiveNav('inbox')

        closeStatusStream(); stopCompletionWatcher()
        activeJobIdRef.current = ''
        setProcessingEvents([]); setCompletedRedactedPages([]); setCurrentPage(1)
        setOriginalImageReady(false); setOriginalImageLoadedPages({}); setRedactedImageReady(false)
        setImageRefreshByPage({}); setSelectedBoxId(null); setOriginalZoom(1); setRedactedZoom(1)
        setPageReadyNotice(''); setLivePages({}); setReviewStates({}); setReviewStatus(null)
        setErrorMessage('')

        const data = await fetchResults(staticSample.job_id)
        activeJobIdRef.current = staticSample.job_id
        setJobId(staticSample.job_id)
        setUploadedName(caseItem.docName || staticSample.job_id)
        setUploadedFile(null)
        applyResults(data, true)

        const initialStates = {}
        ;(data.pages ?? []).forEach((p) => {
          const perPage = {}
          ;(p.decisions ?? []).forEach((d) => {
            if (typeof d.box_id === 'number') perPage[d.box_id] = 'pending'
          })
          initialStates[p.page_number] = p.review_states || perPage
        })
        setReviewStates(initialStates)
        if (typeof data.total_pages === 'number' && data.total_pages > 0) setTotalPages(data.total_pages)
        setUiState('complete')
      } catch (error) {
        setUiState('error')
        setErrorMessage(error instanceof Error ? error.message : 'Failed to open static review.')
      }
      return
    }

    const existing = caseJobs[caseItem.id]
    if (!existing?.jobId) {
      openCase(caseItem, 'redaction')
      return
    }

    setSelectedCase(caseItem)
    setActiveJobView(caseItem.id)
    setIsDemo(true)
    setShowSummary(false)
    setActiveNav('inbox')

    closeStatusStream(); stopCompletionWatcher()
    activeJobIdRef.current = ''
    setProcessingEvents([]); setCompletedRedactedPages([]); setCurrentPage(1)
    setOriginalImageReady(false); setOriginalImageLoadedPages({}); setRedactedImageReady(false)
    setImageRefreshByPage({}); setSelectedBoxId(null); setOriginalZoom(1); setRedactedZoom(1)
    setPageReadyNotice(''); setLivePages({}); setReviewStates({}); setReviewStatus(null)
    setErrorMessage('')

    try {
      const data = await fetchResults(existing.jobId)
      activeJobIdRef.current = existing.jobId
      setJobId(existing.jobId)
      setUploadedName(caseItem.docName || existing.jobId)
      setUploadedFile(null)

      applyResults(data, data.status === 'complete')
      const initialStates = {}
      ;(data.pages ?? []).forEach((p) => {
        const perPage = {}
        ;(p.decisions ?? []).forEach((d) => {
          if (typeof d.box_id === 'number') perPage[d.box_id] = 'pending'
        })
        initialStates[p.page_number] = p.review_states || perPage
      })
      setReviewStates(initialStates)
      if (typeof data.total_pages === 'number' && data.total_pages > 0) setTotalPages(data.total_pages)
      const treatAsStaticComplete = caseItem.id === 'DSAR-2026-1002' || caseItem.id === 'DSAR-2026-1003' || caseItem.id === 'DSAR-2026-1004'
      setUiState(treatAsStaticComplete || data.status === 'complete' ? 'complete' : 'processing')

      if (!treatAsStaticComplete && data.status !== 'complete' && data.status !== 'error') {
        startCompletionWatcher(existing.jobId, caseItem.id)
        openStatusStream(existing.jobId, caseItem.id)
      }
    } catch (error) {
      setUiState('error')
      setErrorMessage(error instanceof Error ? error.message : 'Failed to open case.')
    }
  }

  const handleManualReview = async (caseItem, { forceFresh = false } = {}) => {
    if (!caseItem) return
    if (!forceFresh) {
      // Re-entering an existing job: just navigate, do not re-upload
      const existing = caseJobs[caseItem.id]
      if (existing) {
        openCase(caseItem, existing.status === 'summary' ? 'summary' : 'redaction')
        return
      }
      // Single-job-at-a-time guard
      if (hasActiveJob(caseJobs)) {
        const active = getActiveJob(caseJobs)
        showToastMsg(`Finish or cancel case ${active[0]} first`)
        return
      }
      if (autoRunActive) {
        showToastMsg('Run All is in progress — wait for it to finish first')
        return
      }
    }
    // Synchronously register a transient entry so a fast double-click cannot
    // start a second backend job in the upload window
    setCaseJobs((prev) => ({
      ...prev,
      [caseItem.id]: { jobId: null, status: 'processing', currentPage: 0, totalPages: 0, startedAt: Date.now() },
    }))
    setSelectedCase(caseItem)
    setActiveJobView(caseItem.id)
    setIsDemo(true)
    setShowSummary(false)
    setActiveNav('inbox')
    try {
      const response = await fetch(getSamplePdfForCase(caseItem))
      if (!response.ok) throw new Error('Could not load sample')
      const blob = await response.blob()
      const file = new File([blob], caseItem.docName || 'Sample1_AM_output.pdf', { type: 'application/pdf' })
      await startUploadForFile(file, caseItem.id)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to load sample document.')
      setUiState('error')
      setCaseJobs((prev) => {
        if (!prev[caseItem.id]) return prev
        return { ...prev, [caseItem.id]: { ...prev[caseItem.id], status: 'error', errorMessage: error instanceof Error ? error.message : 'Failed to load sample document.' } }
      })
    }
  }

  const retryCase = (caseItem) => {
    setCaseJobs((prev) => {
      if (!prev[caseItem.id]) return prev
      const next = { ...prev }
      delete next[caseItem.id]
      return next
    })
    handleManualReview(caseItem, { forceFresh: true })
  }

  // ── Summary report functions ──
  const computeConfusionMatrix = () => {
    let tp = 0, tn = 0, fp = 0, fn = 0
    for (const [pageNum, pageStates] of Object.entries(reviewStates)) {
      const pageDecisions = livePages[pageNum]?.decisions ?? []
      for (const d of pageDecisions) {
        const state = pageStates[d.box_id]
        if (!state || state === 'pending') continue
        if (d.redact && state === 'accepted') tp++
        else if (!d.redact && state === 'accepted') tn++
        else if (d.redact && state === 'rejected') fp++
        else if (!d.redact && state === 'rejected') fn++
      }
    }
    const precision = (tp + fp) > 0 ? Math.round((tp / (tp + fp)) * 100) : 100
    const recall = (tp + fn) > 0 ? Math.round((tp / (tp + fn)) * 100) : 100
    const total = tp + tn + fp + fn
    const overrideRate = total > 0 ? Math.round(((fp + fn) / total) * 100) : 0
    const f1 = (precision + recall) > 0 ? Math.round((2 * precision * recall) / (precision + recall)) : 0
    return { tp, tn, fp, fn, precision, recall, overrideRate, f1 }
  }

  const computeRedactionCategories = () => {
    const counts = {}
    for (const [pageNum, pageStates] of Object.entries(reviewStates)) {
      const pageDecisions = livePages[pageNum]?.decisions ?? []
      for (const d of pageDecisions) {
        if (!d.redact || pageStates[d.box_id] !== 'accepted') continue
        const type = d.pii_type || 'Unclassified'
        counts[type] = (counts[type] || 0) + 1
      }
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ type, count }))
  }

  const computeConfidenceDistribution = () => {
    let high = 0, medium = 0, low = 0
    for (const page of Object.values(livePages)) {
      for (const d of page?.decisions ?? []) {
        const pct = Math.round((d.confidence ?? 0) * 100)
        if (pct >= 85) high++
        else if (pct >= 65) medium++
        else low++
      }
    }
    return { high, medium, low }
  }

  const totalFieldsAllPages = Object.values(livePages).reduce((s, p) => s + (p?.total_boxes ?? 0), 0)

  const handleProceed = () => {
    const elapsed = reviewStartTime ? Math.round((Date.now() - reviewStartTime) / 1000) : 0
    const matrix = computeConfusionMatrix()
    const totalRedactionsSnapshot = computeRedactionCategories().reduce((sum, c) => sum + c.count, 0)
    const totalFieldsSnapshot = Object.values(livePages).reduce((s, p) => s + (p?.total_boxes ?? 0), 0)
    setSummaryReviewTime(elapsed)
    if (selectedCase?.id) {
      setSummarySnapshotByCase((prev) => ({
        ...prev,
        [selectedCase.id]: {
          tp: matrix.tp,
          tn: matrix.tn,
          fp: matrix.fp,
          fn: matrix.fn,
          precision: matrix.precision,
          recall: matrix.recall,
          f1: matrix.f1,
          totalRedactions: totalRedactionsSnapshot,
          totalFieldsAllPages: totalFieldsSnapshot,
          totalPages,
          reviewTimeSec: elapsed,
        },
      }))
    }
    if (selectedCase?.channel === 'Audit' && selectedCase?.id) {
      setAuditLastViewByCase((prev) => ({ ...prev, [selectedCase.id]: 'summary' }))
    }
    setShowSummary(true)
    if (selectedCase) {
      setCaseJobs((prev) => {
        if (!prev[selectedCase.id]) return prev
        return { ...prev, [selectedCase.id]: { ...prev[selectedCase.id], status: 'summary' } }
      })
    }
  }

  const resolveSelectedCaseId = () => (
    selectedCase?.id || selectedCase?.audit_row_id || selectedCase?.inbox_case_id || ''
  )

  const moveToCompleted = () => {
    if (selectedCase) {
      const caseId = resolveSelectedCaseId()
      if (!caseId) return
      const now = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      setPendingCases((prev) => prev.filter((c) => c.id !== caseId))
      setCompletedCases((prev) => [{
        ...selectedCase,
        id: caseId,
        completedDate: now,
        sentForQa: now,
        reviewed: 'Yes',
        reviewedOn: now,
        reviewedBy: AGENT_NAME,
        qaTeam: 'Self-Review',
      }, ...prev])
      setCaseJobs((prev) => {
        if (!prev[caseId]) return prev
        const next = { ...prev }
        delete next[caseId]
        return next
      })
    }
    setShowSummary(false)
    setSelectedCase(null)
    clearAll()
  }

  const markSummaryLinkReadyForAuditCase = (dispatchLabel) => {
    const caseId = resolveSelectedCaseId()
    if (!caseId) return
    setAuditSummaryLinksByCase((prev) => ({
      ...prev,
      [caseId]: {
        enabled: true,
        dispatchLabel,
        updatedAt: Date.now(),
      },
    }))
  }

  const downloadSummaryReport = () => {
    const { tp, tn, fp, fn, precision, recall, overrideRate } = computeConfusionMatrix()
    const categories = computeRedactionCategories()
    const dist = computeConfidenceDistribution()
    const mins = Math.floor(summaryReviewTime / 60)
    const secs = summaryReviewTime % 60
    const content = [
      'DSAR Summary Report',
      '===================',
      `Case ID:       ${selectedCase?.id ?? 'N/A'}`,
      `Requested By:  ${selectedCase?.requestedBy ?? 'N/A'}`,
      `Channel:       ${selectedCase?.channel ?? 'N/A'}`,
      `Date Received: ${selectedCase?.dateReceived ?? 'N/A'}`,
      `Due Date:      ${selectedCase?.dueDate ?? 'N/A'}`,
      `Total Pages:   ${totalPages}`,
      `Total Fields:  ${totalFieldsAllPages}`,
      '',
      'Redaction Categories',
      '--------------------',
      ...categories.map((c) => `${c.type}: ${c.count}`),
      '',
      'Confidence Distribution',
      '-----------------------',
      `High:   ${dist.high}`,
      `Medium: ${dist.medium}`,
      `Low:    ${dist.low}`,
      '',
      'Confusion Matrix',
      '----------------',
      `True Positive (TP):  ${tp}`,
      `True Negative (TN):  ${tn}`,
      `False Positive (FP): ${fp}`,
      `False Negative (FN): ${fn}`,
      `Precision:           ${precision}%`,
      `Recall:              ${recall}%`,
      `Override Rate:       ${overrideRate}%`,
      '',
      'Audit Trail',
      '-----------',
      `Time to Review: ${mins}m ${secs}s`,
      `Agent:          ${AGENT_NAME} (${AGENT_ID})`,
      `Timestamp:      ${new Date().toLocaleString()}`,
      `Status:         Ready to Dispatch`,
    ].join('\n')
    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${selectedCase?.id || 'DSAR'}_Summary_Report.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleSendEmail = () => {
    setShowEmailForm(false)
    markSummaryLinkReadyForAuditCase('Email')
    showToastMsg(`Case ${selectedCase?.id} sent via email to ${emailTo || 'recipient'}. Moved to Completed.`)
    moveToCompleted()
  }

  const handleDispatch = (method) => {
    if (method === 'sharepoint') {
      markSummaryLinkReadyForAuditCase('SharePoint')
      showToastMsg(`Case ${selectedCase?.id} dispatched via SharePoint. Moved to Completed.`)
      moveToCompleted()
    } else if (method === 'email') {
      setEmailTo('')
      setEmailSubject(`DSAR Case ${selectedCase?.id} – Redacted Documents`)
      setEmailNote('')
      setShowEmailForm(true)
    } else if (method === 'download-original') {
      openDownloadOriginal()
    } else if (method === 'download-redacted') {
      openDownload()
    } else if (method === 'download-both') {
      openDownloadOriginal()
      openDownload()
    } else if (method === 'download-summary') {
      downloadSummaryReport()
    } else if (method === 'save') {
      showToastMsg(`Case ${selectedCase?.id} saved and moved to Completed.`)
      moveToCompleted()
    }
  }

  // ── Render helpers ──

  const renderDemoContent = ({ headerOverride } = {}) => (
    <div className="demo-content">
      {headerOverride ? headerOverride : selectedCase ? (
        <div className="redact-case-banner">
          <button
            type="button"
            className="redact-case-back"
            onClick={() => {
              const isAuditCase = selectedCase?.channel === 'Audit'
              const backNav = isAuditCase ? 'audit' : 'inbox'
              if (isAuditCase) {
                setActiveJobView(null)
                setSelectedCase(null)
              }
              setIsDemo(false)
              setShowSummary(false)
              setActiveNav(backNav)
            }}
            title="Back"
          >
            ← Back
          </button>
          {uiState === 'processing' ? (
            <button
              type="button"
              className="redact-case-cancel"
              onClick={() => setCancelConfirmOpen(true)}
              title="Discard this redaction"
            >
              Cancel job
            </button>
          ) : null}
          <div className="redact-case-info">
            <span className="redact-case-eyebrow">Processing Case</span>
            <strong className="redact-case-id">{selectedCase.id}</strong>
          </div>
          <div className="redact-case-meta">
            <span className="redact-case-pill">{selectedCase.channel}</span>
            <span className="redact-case-pill">{selectedCase.requestedBy}</span>
            <span className="redact-case-pill redact-case-pill-mono">Due {selectedCase.dueDate}</span>
            <span className={getDaysChipClass(pendingLiveDaysRemaining(selectedCase))}>
              {pendingLiveDaysRemaining(selectedCase) === 0 ? 'Due today' : `${pendingLiveDaysRemaining(selectedCase)}d remaining`}
            </span>
          </div>
        </div>
      ) : null}

      {uiState === 'error' ? (
        <div className="alert alert-danger alert-inline" role="alert">
          <span>{errorMessage || 'Processing failed. Please retry.'}</span>
          <button type="button" className="btn btn-danger btn-sm" onClick={retryFromError}>Retry</button>
        </div>
      ) : null}

      {compactLayout ? (
        <div className="mobile-tabs">
          {[{ key: 'original', label: 'Original Image' }, { key: 'redacted', label: 'Redacted Image' }, { key: 'analysis', label: 'Decision Panel' }].map((item) => (
            <button key={item.key} type="button" className={`tab-btn ${activePanel === item.key ? 'active' : ''}`} onClick={() => setActivePanel(item.key)}>{item.label}</button>
          ))}
        </div>
      ) : null}

      {uiState === 'processing' ? (
        <section className="processing-overview-wrap">
          <div className="processing-card processing-overview-card">
            <div className="status-steps">
              {PIPELINE_STEPS.map((step, index) => {
                const stateClass = index < currentStepIndex ? 'done' : index === currentStepIndex ? 'active' : 'pending'
                return (
                  <div key={step} className="status-step-wrap">
                    <div className={`status-step ${stateClass}`}>{stateClass === 'done' ? '✓' : stateClass === 'active' ? '•••' : '•'}</div>
                    <div className={`status-label ${stateClass}`}>{step}</div>
                    {index < PIPELINE_STEPS.length - 1 ? <div className={`status-connector ${index < currentStepIndex ? 'done' : ''}`} /> : null}
                  </div>
                )
              })}
            </div>
            <div className="process-name-wrap">
              <div className="process-name-title">{currentProcessAgent || 'Waiting for first process update...'}</div>
              {visibleProcessAgents.length > 0 ? (
                <div className="process-name-strip">
                  {visibleProcessAgents.map((name) => (
                    <span key={name} className={`process-chip ${name === currentProcessAgent ? 'active' : ''}`}>{name}</span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section className="panel-grid">
        {/* Original panel */}
        <article className={`panel-card panel-original ${compactLayout && activePanel !== 'original' ? 'hidden-mobile' : ''}`}>
          <header className="panel-header panel-header-actions">
            <span>Original Document</span>
          </header>
          <div className="panel-scroll">
            {jobId ? (
              <>
                <div className="pdf-toolbar">
                  <div className="small text-muted">Page {currentPage}</div>
                  <div className="zoom-controls">
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setOriginalZoom((p) => Math.min(2.5, p + 0.1))}>Zoom In</button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setOriginalZoom((p) => Math.max(0.5, p - 0.1))}>Zoom Out</button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setOriginalZoom(1)}>Reset</button>
                  </div>
                </div>
                {canRenderPreviewImage ? (
                  <div className="image-stage" onMouseEnter={updateHoverFocus} onMouseMove={updateHoverFocus} onMouseLeave={clearHoverFocus}>
                    <img className="result-image zoomable" style={{ transform: `scale(${originalZoom})` }} src={previewImageSrc} alt={`Original page ${currentPage}`} onError={() => setOriginalImageReady(false)} />
                    {hoverFocus.active ? <div className="hover-lens-marker" style={{ left: `${hoverFocus.xPct}%`, top: `${hoverFocus.yPct}%` }} /> : null}
                    {hoverFocus.active ? <div className="hover-zoom-preview" style={{ backgroundImage: `url("${previewImageSrc}")`, backgroundPosition: `${hoverFocus.xPct}% ${hoverFocus.yPct}%`, backgroundSize: `${HOVER_ZOOM_FACTOR * 100}%`, ...getHoverPreviewPositionStyle() }} /> : null}
                  </div>
                ) : (
                  <div className="empty-state">
                    {originalImageMissingByPage[currentPage]
                      ? 'Original page preview is unavailable for this saved job.'
                      : 'Original page preview will appear when available.'}
                  </div>
                )}
                <img
                  className="d-none"
                  src={originalImageUrl}
                  alt=""
                  onLoad={() => {
                    setOriginalImageReady(true)
                    setOriginalImageMissingByPage((prev) => ({ ...prev, [currentPage]: false }))
                    setOriginalImageLoadedPages((prev) => ({ ...prev, [`${jobId}-${currentPage}`]: true }))
                  }}
                  onError={() => {
                    setOriginalImageReady(false)
                    setOriginalImageMissingByPage((prev) => ({ ...prev, [currentPage]: true }))
                  }}
                />
                <img className="d-none" src={redactedImageUrl} alt="" onLoad={() => setRedactedImageReady(true)} onError={() => setRedactedImageReady(false)} />
              </>
            ) : <div className="empty-state">Processing will begin automatically.</div>}
          </div>
        </article>

        {/* Decision panel */}
        <article className={`panel-card panel-analysis panel-decision ${compactLayout && activePanel !== 'analysis' ? 'hidden-mobile' : ''}`}>
          <header className="panel-header panel-header-actions">
            <span>Decision Panel</span>
            {uiState === 'processing' ? (
              <div className="analysis-header-progress">
                <div className="analysis-header-track"><div className="analysis-header-fill" style={{ width: `${processingPagePercent}%` }} /></div>
                <span className="analysis-header-text">{processingPageValue}/{Math.max(1, totalPages)}</span>
              </div>
            ) : null}
          </header>
          <div className="panel-scroll">
            {!analysisReady ? (
              uiState === 'processing' && jobId ? (
                <section className="processing-inline">
                  <div className="processing-centered-title">Processing page {currentPage}...</div>
                  <div className="processing-centered-spinner" />
                </section>
              ) : <div className="empty-state">{jobId ? `Page ${currentPage} analysis not ready yet.` : 'Analysis will appear after processing.'}</div>
            ) : (
              <>
                <section className="info-card">
                  <div className="classification-row">
                    <strong>Document Classified: {String(pageClassification?.document_type ?? 'unknown').replaceAll('_', ' ').toUpperCase()}</strong>
                    <span className={`confidence-pill ${confidenceTone}`}>Confidence: {classificationConfidence}%</span>
                  </div>
                </section>
                <section className="stat-grid">
                  <button type="button" className={`stat-card stat-card-blue ${decisionView === 'all' ? 'stat-card-active' : ''}`} aria-pressed={decisionView === 'all'} onClick={() => setDecisionView('all')}><span>Total Fields</span><strong className="stat-blue">{totalFields}</strong></button>
                  <button type="button" className={`stat-card stat-card-red ${decisionView === 'redacted' ? 'stat-card-active' : ''}`} aria-pressed={decisionView === 'redacted'} onClick={() => setDecisionView('redacted')}><span>Redacted</span><strong className="stat-red">{redactedCount}</strong></button>
                  <button type="button" className={`stat-card stat-card-green ${decisionView === 'kept' ? 'stat-card-active' : ''}`} aria-pressed={decisionView === 'kept'} onClick={() => setDecisionView('kept')}><span>Kept</span><strong className="stat-green">{keptCount}</strong></button>
                </section>
                <section className="decision-section">
                  <div className="decision-toolbar">
                    <div className="decision-toolbar-row"><strong>Redaction Summary</strong></div>
                    <div className="toolbar-inputs">
                      <select value={selectedType ?? ''} onChange={(e) => setSelectedType(e.target.value || null)}>
                        <option value="">Select PII type</option>
                        <option value="__all__">All ({filteredDecisions.length})</option>
                        {piiTypeSummary.map((item) => <option key={item.type} value={item.type}>{item.type} ({item.count})</option>)}
                      </select>
                      <input type="search" placeholder="Search text or reason" value={searchValue} onChange={(e) => setSearchValue(e.target.value)} />
                    </div>
                  </div>
                  {analysisReady && hasCurrentPageRedacted ? (
                    <div className="review-bulk-bar">
                      <div className="review-progress-row">
                        <span className="review-progress-label">Review: {currentPageReviewCounts.accepted + currentPageReviewCounts.rejected}/{currentPageReviewCounts.total} reviewed</span>
                        {currentPageReviewCounts.pending > 0 ? <span className="review-pending-count">{currentPageReviewCounts.pending} pending</span> : <span className="review-complete-badge">Page Complete</span>}
                      </div>
                      {currentPageReviewCounts.pending > 0 ? (
                        <div className="review-bulk-actions">
                          <button type="button" className="review-bulk-btn review-bulk-accept" onClick={() => bulkReview('accept')}>Accept {currentPageReviewCounts.pending} Remaining</button>
                          <button type="button" className="review-bulk-btn review-bulk-reject" onClick={() => bulkReview('reject')}>Reject {currentPageReviewCounts.pending} Remaining</button>
                        </div>
                      ) : null}
                      {(currentPageReviewCounts.accepted > 0 || currentPageReviewCounts.rejected > 0) ? <button type="button" className="reset-original-btn" onClick={resetPageReview}>↩ Reset Page to Pending</button> : null}
                    </div>
                  ) : null}
                  {filteredDecisions.length === 0 ? <div className="empty-state">No decisions match the selected filters.</div> : null}
                  {filteredDecisions.length > 0 && selectedType === null ? <div className="empty-state">Select a PII type to view decision cards.</div> : null}
                  <div className={`decision-cards-collapse ${selectedType ? 'open' : ''}`}>
                    {selectedType ? <div className="decision-selected-title">{selectedType === '__all__' ? 'All' : selectedType} ({selectedTypeDecisions.length})</div> : null}
                    {visibleSelectedTypeDecisions.map((item) => {
                      const boxReviewState = getBoxReviewState(item.boxId)
                      const reviewStateClass = boxReviewState === 'accepted' ? 'decision-card-review-accepted' : boxReviewState === 'rejected' ? 'decision-card-review-rejected' : 'decision-card-review-pending'
                      return (
                        <div key={item.id} data-box-id={item.boxId} className={`decision-card ${selectedBoxId === item.boxId ? 'decision-card-active' : ''} ${reviewStateClass}`} onClick={() => setSelectedBoxId(item.boxId)}>
                          <div className="decision-head">
                            <div className="badge-wrap">
                              <span className={`decision-badge ${item.redact ? 'badge-red' : 'badge-green'}`}>{item.decision}</span>
                              {boxReviewState === 'accepted' ? <span className="decision-badge badge-accepted">ACCEPTED</span> : null}
                              {boxReviewState === 'rejected' ? <span className="decision-badge badge-rejected">REJECTED</span> : null}
                              {boxReviewState === 'pending' ? <span className="decision-badge badge-pending-review">PENDING</span> : null}
                              {item.piiType ? <span className="category-badge">{item.piiType}</span> : null}
                              <span className={`confidence-chip ${getConfidenceTone(Math.round(item.confidence * 100))}`}>{Math.round(item.confidence * 100)}%</span>
                            </div>
                            {hasCurrentPageRedacted ? (
                              <div className="review-actions">
                                {boxReviewState === 'pending' ? (
                                  <><button type="button" className="review-btn review-accept" onClick={(e) => { e.stopPropagation(); reviewBox(item.boxId, 'accept') }}>✓ Accept</button><button type="button" className="review-btn review-reject" onClick={(e) => { e.stopPropagation(); reviewBox(item.boxId, 'reject') }}>✗ Reject</button></>
                                ) : <button type="button" className="review-btn review-undo" onClick={(e) => { e.stopPropagation(); reviewBox(item.boxId, 'pending') }}>↩ Undo</button>}
                              </div>
                            ) : null}
                          </div>
                          <div className="decision-box-id">Box ID: {item.boxId}</div>
                          <div className={`quoted-text ${boxReviewState === 'rejected' ? 'text-strikethrough' : ''}`}>"{item.text}"</div>
                          <p className="reason-text-full"><span className="reason-label">Reasoning:</span> <span className="reason-value">{item.reason}</span></p>
                        </div>
                      )
                    })}
                    {selectedTypeDecisions.length > visibleCount ? <button type="button" className="btn btn-outline-secondary btn-sm mt-2" onClick={() => setVisibleCount((p) => p + DECISION_PAGE_SIZE)}>Load more decisions</button> : null}
                  </div>
                </section>
              </>
            )}
          </div>
        </article>

        {/* Redacted panel */}
        <article className={`panel-card panel-redacted ${compactLayout && activePanel !== 'redacted' ? 'hidden-mobile' : ''}`}>
          <header className="panel-header panel-header-actions"><span>Redaction Preview</span></header>
          <div className="panel-scroll">
            {jobId ? (
              <>
                <div className="pdf-toolbar">
                  <div className="small text-muted">Page {currentPage}</div>
                  <div className="zoom-controls">
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setRedactedZoom((p) => Math.min(2.5, p + 0.1))}>Zoom In</button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setRedactedZoom((p) => Math.max(0.5, p - 0.1))}>Zoom Out</button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setRedactedZoom(1)}>Reset</button>
                  </div>
                </div>
                {hasCurrentPageRedacted && canRenderPreviewImage ? (
                  <div className="image-stage redaction-preview-stage" style={{ transform: `scale(${redactedZoom})`, transformOrigin: 'top left' }}>
                    <img ref={redactedImgRef} className="result-image" src={previewImageSrc} alt={`Page ${currentPage} preview`} onLoad={(e) => setRedactedNatSize({ w: e.target.naturalWidth, h: e.target.naturalHeight })} />
                    {redactedNatSize.w > 1 && overlayBoxes.map((box) => (
                      <div
                        key={box.key ?? `overlay-${box.boxId}`}
                        data-overlay-box-id={box.boxId}
                        className={`review-overlay-box review-overlay-${box.overlayType} ${selectedBoxId === box.boxId ? 'review-overlay-selected' : ''}`}
                        style={{ left: `${(box.bbox.x0 / redactedNatSize.w) * 100}%`, top: `${(box.bbox.y0 / redactedNatSize.h) * 100}%`, width: `${((box.bbox.x1 - box.bbox.x0) / redactedNatSize.w) * 100}%`, height: `${((box.bbox.y1 - box.bbox.y0) / redactedNatSize.h) * 100}%` }}
                        onClick={() => { setSelectedBoxId(box.boxId); const matchesView = decisionView === 'all' || (decisionView === 'redacted' ? box.redact : !box.redact); if (!matchesView) setDecisionView('all') }}
                        title={`Box ${box.boxId}: ${box.text}`}
                      />
                    ))}
                  </div>
                ) : <div className="empty-state">{hasCurrentPageRedacted ? 'Loading page preview...' : `Page ${currentPage} redaction not ready yet.`}</div>}
              </>
            ) : <div className="empty-state">No redacted output yet.</div>}
          </div>
        </article>
      </section>

      <div className="action-row bottom-actions">
        {jobId ? (
          <div className="action-row-center-pager">
            <div className="page-number-list">
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((page) => {
                const pageReview = reviewStatus?.pages?.[String(page)]
                const pageReviewStatus = pageReview?.status ?? 'not_started'
                const statusIcon = pageReviewStatus === 'complete' ? ' ●' : pageReviewStatus === 'partial' ? ' ◐' : ''
                return <button key={`pager-page-${page}`} type="button" className={`page-number-chip ${page === currentPage ? 'active' : ''} ${pageReviewStatus === 'complete' ? 'page-reviewed' : ''}`} onClick={() => setCurrentPage(page)}>{page}{statusIcon}</button>
              })}
            </div>
            {pageReadyNotice ? <div className="page-ready-notice">{pageReadyNotice}</div> : null}
          </div>
        ) : null}
        {reviewStatus?.warnings?.length > 0 && uiState === 'complete' ? (
          <div className="review-warnings">{reviewStatus.warnings.map((w, i) => <div key={i} className="review-warning-item">⚠️ {w}</div>)}</div>
        ) : null}
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={rerunAnalysis} disabled={!uploadedFile || uiState === 'processing'}>Re-run Analysis</button>
        <button
          type="button"
          className="btn btn-proceed btn-sm"
          onClick={handleProceed}
          disabled={!jobId || uiState !== 'complete' || !allPagesReviewed}
          title={!allPagesReviewed && uiState === 'complete' ? 'Review all pages first' : ''}
        >
          {!allPagesReviewed && uiState === 'complete' ? 'Review All Pages First' : 'Proceed →'}
        </button>
        <button
          type="button"
          className="btn btn-outline-danger btn-sm"
          onClick={clearAll}
          disabled={uiState === 'processing'}
          title={uiState === 'processing' ? 'Locked while redaction is running' : ''}
        >Clear</button>
      </div>
    </div>
  )

  const renderSummaryReport = () => {
    const snapshot = selectedCase?.id ? summarySnapshotByCase[selectedCase.id] : null
    const liveMatrix = computeConfusionMatrix()
    const tp = snapshot?.tp ?? liveMatrix.tp
    const tn = snapshot?.tn ?? liveMatrix.tn
    const fp = snapshot?.fp ?? liveMatrix.fp
    const fn = snapshot?.fn ?? liveMatrix.fn
    const cmTotal = Math.max(1, tp + tn + fp + fn)
    const summaryConfusionBars = [
      { label: 'TP', title: 'True Positive', value: tp, percentage: (tp / cmTotal) * 100, fillClass: 'qa-cm-fill-tp' },
      { label: 'TN', title: 'True Negative', value: tn, percentage: (tn / cmTotal) * 100, fillClass: 'qa-cm-fill-tn' },
      { label: 'FP', title: 'False Positive', value: fp, percentage: (fp / cmTotal) * 100, fillClass: 'qa-cm-fill-fp' },
      { label: 'FN', title: 'False Negative', value: fn, percentage: (fn / cmTotal) * 100, fillClass: 'qa-cm-fill-fn' },
    ]
    const summaryConfusionMax = Math.max(...summaryConfusionBars.map((d) => d.value), 1)
    const precision = snapshot?.precision ?? liveMatrix.precision
    const recall = snapshot?.recall ?? liveMatrix.recall
    const f1 = snapshot?.f1 ?? liveMatrix.f1
    const totalRedactions = snapshot?.totalRedactions ?? computeRedactionCategories().reduce((sum, c) => sum + c.count, 0)
    const totalPagesValue = snapshot?.totalPages ?? totalPages
    const totalFieldsValue = snapshot?.totalFieldsAllPages ?? totalFieldsAllPages

    return (
      <div className="summary-screen">
        {/* Header */}
        <div className="summary-header-bar">
          <div className="summary-header-left">
            <span className="summary-header-success-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="10" cy="10" r="9" />
                <path d="M5.5 10.4l3.1 3 5.9-6" />
              </svg>
            </span>
            <h2 className="summary-title">Summary Ready{selectedCase?.id ? <> — <span className="summary-title-case">{selectedCase.id}</span></> : null}</h2>
          </div>
          <button
            type="button"
            className="summary-back-btn"
            onClick={() => {
              if (selectedCase?.channel === 'Audit' && selectedCase?.id) {
                setAuditLastViewByCase((prev) => ({ ...prev, [selectedCase.id]: 'redaction' }))
              }
              setShowSummary(false)
              setIsDemo(true)
              if (selectedCase) {
                setCaseJobs((prev) => {
                  if (!prev[selectedCase.id]) return prev
                  return { ...prev, [selectedCase.id]: { ...prev[selectedCase.id], status: 'ready' } }
                })
              }
            }}
          >
            ← Edit Decisions
          </button>
        </div>

        {/* 1. Case Details */}
        <section className="summary-card">
          <h3 className="summary-card-title">Case Details</h3>
          <div className="summary-detail-grid">
            <div className="summary-detail-item">
              <span className="summary-detail-label">Case ID</span>
              <span className="summary-detail-value summary-detail-mono">{selectedCase?.id ?? '—'}</span>
            </div>
            <div className="summary-detail-item">
              <span className="summary-detail-label">Channel</span>
              <span className="summary-detail-value">{selectedCase?.channel ?? '—'}</span>
            </div>
            <div className="summary-detail-item">
              <span className="summary-detail-label">Requested By</span>
              <span className="summary-detail-value">{selectedCase?.requestedBy ?? '—'}</span>
            </div>
            <div className="summary-detail-item">
              <span className="summary-detail-label">Date Received</span>
              <span className="summary-detail-value">{selectedCase?.dateReceived ?? '—'}</span>
            </div>
            <div className="summary-detail-item">
              <span className="summary-detail-label">Due Date</span>
              <span className="summary-detail-value">{selectedCase?.dueDate ?? '—'}</span>
            </div>
            <div className="summary-detail-item">
              <span className="summary-detail-label">Days Remaining</span>
              <span className="summary-detail-value">
                {selectedCase ? (
                  <span className={getDaysChipClass(pendingLiveDaysRemaining(selectedCase))}>
                    {pendingLiveDaysRemaining(selectedCase) === 0 ? 'Due today' : `${pendingLiveDaysRemaining(selectedCase)}d`}
                  </span>
                ) : '—'}
              </span>
            </div>
          </div>
        </section>

        {/* 2. KPI strip — Dashboard style */}
        <div className="dash-kpi-row summary-kpi-row">
          <div className="dash-kpi-card">
            <span className="dash-kpi-label">Total Pages</span>
            <strong className="dash-kpi-value">{totalPagesValue}</strong>
          </div>
          <div className="dash-kpi-card">
            <span className="dash-kpi-label">Total Fields</span>
            <strong className="dash-kpi-value">{totalFieldsValue}</strong>
          </div>
          <div className="dash-kpi-card dash-kpi-orange">
            <span className="dash-kpi-label">Total Redactions</span>
            <strong className="dash-kpi-value">{totalRedactions}</strong>
          </div>
          <div className="dash-kpi-card">
            <span className="dash-kpi-label">Precision</span>
            <strong className="dash-kpi-value">{precision}%</strong>
          </div>
          <div className="dash-kpi-card">
            <span className="dash-kpi-label">Recall</span>
            <strong className="dash-kpi-value">{recall}%</strong>
          </div>
          <div className="dash-kpi-card">
            <span className="dash-kpi-label">F1 Score</span>
            <strong className="dash-kpi-value">{f1}%</strong>
          </div>
        </div>

        {/* 3. Confusion Matrix */}
        <section className="summary-card">
          <h3 className="summary-card-title">Confusion Matrix</h3>
          <div className="qa-cm-bars-wrap">
            {summaryConfusionBars.map((item) => {
              const fillPct = (item.value / summaryConfusionMax) * 100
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
        </section>

        {/* 4 & 5. Action bar */}
        <div className="summary-actions">
          <div className="summary-action-group">
            <span className="summary-action-label">Download</span>
            <button type="button" className="summary-action-btn" onClick={() => handleDispatch('download-original')}>Original</button>
            <button type="button" className="summary-action-btn" onClick={() => handleDispatch('download-redacted')}>Redacted</button>
            <button type="button" className="summary-action-btn" onClick={() => handleDispatch('download-both')}>Both</button>
          </div>
          <div className="summary-action-group summary-action-group-end">
            <button type="button" className="summary-action-btn summary-action-btn-secondary" onClick={() => handleDispatch('email')}>Send via Email</button>
            <button type="button" className="summary-action-btn summary-action-btn-primary" onClick={() => handleDispatch('sharepoint')}>Push to SharePoint</button>
          </div>
        </div>
      </div>
    )
  }

  const renderInbox = () => {
    const isPending = inboxMode === 'pending'
    const displayPending = getFilteredPendingCases()
    const displayCompleted = completedScopeIds == null
      ? completedCases
      : completedCases.filter((c) => completedScopeIds.includes(c.id))
    const filterCount = pendingCases.length - displayPending.length
    const visiblePendingCount = displayPending.length
    const visibleBreachingCount = displayPending.filter((c) => pendingLiveDaysRemaining(c) <= 1).length
    const visibleAvgDays = displayPending.length > 0
      ? (displayPending.reduce((s, c) => s + pendingLiveDaysRemaining(c), 0) / displayPending.length).toFixed(1)
      : '—'
    const visibleOldestDays = displayPending.length > 0
      ? Math.max(...displayPending.map((c) => {
        const d = new Date(c.dateReceived.replace(/(\d+) (\w+) (\d+)/, '$1 $2 $3'))
        return Math.floor((Date.now() - d) / 86400000)
      }))
      : '—'
    const hasActiveFilters = Boolean(filterChannel || filterRequestedBy || filterDueDays || filterAction)
    const visibleRunWithFiltersCount = hasActiveFilters ? getFilteredPendingCases().length : 0
    const visibleRunAllCount = pendingCases.length

    const completedKpis = (() => {
      if (!inboxCountsUnlocked) return null
      const rows = displayCompleted
      const docCount = rows.length
      const qaCount = rows.filter((r) => r.sentForQa).length
      const sumTf = rows.length > 0 ? 1_578_000 : 0
      const sumRed = rows.reduce((s, r) => s + (typeof r.totalFieldsRedaction === 'number' ? r.totalFieldsRedaction : 0), 0)
      const mins = rows.map((r) => {
        const t = r.processingTime
        if (!t || typeof t !== 'string') return null
        const v = parseFloat(t)
        return Number.isFinite(v) ? v : null
      }).filter((x) => x != null)
      const avgProc = mins.length ? `${(mins.reduce((a, b) => a + b, 0) / mins.length).toFixed(1)} min` : '—'
      return { docCount, qaCount, sumTf, sumRed, avgProc }
    })()

    const handleSortClick = (col) => {
      if (inboxSortColumn === col) setInboxSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
      else { setInboxSortColumn(col); setInboxSortDir('asc') }
    }
    const sortedPending = (() => {
      if (!inboxSortColumn) return displayPending
      const arr = [...displayPending]
      arr.sort((a, b) => {
        const av = inboxSortColumn === 'daysRemaining' ? pendingLiveDaysRemaining(a) : parseUKDate(a[inboxSortColumn])
        const bv = inboxSortColumn === 'daysRemaining' ? pendingLiveDaysRemaining(b) : parseUKDate(b[inboxSortColumn])
        return inboxSortDir === 'asc' ? av - bv : bv - av
      })
      return arr
    })()
    const SortHeader = ({ col, children }) => (
      <th className="inbox-th-sortable" onClick={() => handleSortClick(col)}>
        <span className="inbox-th-inner">
          {children}
          <span className="inbox-sort-icons">
            <span className={`inbox-sort-up ${inboxSortColumn === col && inboxSortDir === 'asc' ? 'active' : ''}`}>▲</span>
            <span className={`inbox-sort-down ${inboxSortColumn === col && inboxSortDir === 'desc' ? 'active' : ''}`}>▼</span>
          </span>
        </span>
      </th>
    )

    const activeEntry = getActiveJob(caseJobs)
    const activeCaseId = activeEntry ? activeEntry[0] : null
    const jobsActive = hasActiveJob(caseJobs)

    const renderRowAction = (row) => {
      const job = caseJobs[row.id] ?? null

      if (job?.status === 'processing') {
        const pageLabel = job.totalPages > 0
          ? `Processing — page ${Math.max(1, job.currentPage)} / ${job.totalPages}`
          : 'Processing…'
        return (
          <div className="row-action row-action-processing">
            <span className="row-action-spinner" aria-hidden="true" />
            <span className="row-action-text">{pageLabel}</span>
          </div>
        )
      }

      if (job?.status === 'ready') {
        return (
          <div className="row-action row-action-ready">
            <span className="row-action-text">Pushed To Audit</span>
          </div>
        )
      }

      if (job?.status === 'summary') {
        return (
          <div className="row-action row-action-ready">
            <span className="row-action-text">Pushed To Audit</span>
          </div>
        )
      }

      if (job?.status === 'error') {
        return (
          <div className="row-action row-action-error">
            <span className="row-action-text" title={job.errorMessage || ''}>Error</span>
            <button type="button" className="row-action-btn row-action-btn-retry" onClick={() => retryCase(row)}>Retry</button>
          </div>
        )
      }

      // Idle — Review opens the existing case-detail modal
      const hasRunStarted = Object.keys(caseJobs).length > 0 || qaValidationReady || autoRunActive
      if (!hasRunStarted) {
        return (
          <div className="row-action row-action-ready">
            <span className="row-action-text">Pending</span>
          </div>
        )
      }
      const otherJobActive = activeCaseId !== null && activeCaseId !== row.id
      const blocked = otherJobActive || autoRunActive
      const tooltip = otherJobActive
        ? `Finish or cancel case ${activeCaseId} first`
        : autoRunActive
          ? 'Run All is in progress'
          : 'Open redaction screen'
      return (
        <button
          type="button"
          className="row-action-btn row-action-btn-review"
          onClick={() => setReviewDetailCase(row)}
          disabled={blocked}
          title={tooltip}
        >
          Review
        </button>
      )
    }

    const rowStatusClass = (row) => {
      const status = caseJobs[row.id]?.status
      if (!status) return ''
      return `inbox-row-${status}`
    }

    return (
      <div className="inbox-screen">
        {/* Auto-run progress banner */}
        {autoRunActive ? (
          <div className="autorun-banner">
            <div className="autorun-spinner" />
            <span className="autorun-banner-text">Auto-redacting: {autoRunCompleteCount} / {autoRunTotalCount} complete</span>
            <div className="autorun-banner-track">
              <div className="autorun-banner-fill" style={{ width: `${autoRunTotalCount > 0 ? (autoRunCompleteCount / autoRunTotalCount) * 100 : 0}%` }} />
            </div>
          </div>
        ) : null}

        <div className="inbox-header">
          <button type="button" className={`inbox-mode-toggle ${isPending ? 'mode-pending' : 'mode-completed'}`} onClick={() => setInboxMode(isPending ? 'completed' : 'pending')} title={`Switch to ${isPending ? 'Completed Requests' : 'Pending Requests'}`}>
            <span className="toggle-track"><span className="toggle-thumb" /></span>
            <span className="toggle-label">{isPending ? 'Pending Requests' : 'Completed Requests'}</span>
          </button>
        </div>

        {isPending ? (
          <>
            <div className="inbox-summary-grid">
              <div className="inbox-summary-card"><span className="summary-label">Total Pending</span><strong className="summary-value summary-blue">{visiblePendingCount}</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Breaching SLA</span><strong className="summary-value summary-red">{visibleBreachingCount}</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Avg. Days Remaining</span><strong className="summary-value summary-amber">{visibleAvgDays} days</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Oldest Case</span><strong className="summary-value summary-dim">{visibleOldestDays === '—' ? '—' : `${visibleOldestDays} days`}</strong></div>
            </div>

            {/* Filter & run bar */}
            <div className="filter-bar">
              <select className="filter-select" value={filterChannel} onChange={(e) => setFilterChannel(e.target.value)} disabled={autoRunActive}>
                <option value="">All Channels</option>
                <option value="Email">Email</option>
                <option value="Online">Online</option>
              </select>
              <select className="filter-select" value={filterRequestedBy} onChange={(e) => setFilterRequestedBy(e.target.value)} disabled={autoRunActive}>
                <option value="">All Requestors</option>
                <option value="CMC">CMC</option>
                <option value="Customer">Customer</option>
              </select>
              <select className="filter-select" value={filterDueDays} onChange={(e) => setFilterDueDays(e.target.value)} disabled={autoRunActive}>
                <option value="">Any Due Date</option>
                <option value="1">Due in 1 day</option>
                <option value="3">Due in 3 days</option>
                <option value="7">Due in 7 days</option>
              </select>
              <select className="filter-select" value={filterAction} onChange={(e) => setFilterAction(e.target.value)} disabled={autoRunActive}>
                <option value="">Action</option>
                <option value="Review">Review</option>
                <option value="Error">Error</option>
              </select>
              <div className="filter-run-btns">
                <button
                  type="button"
                  className="btn-run btn-run-filters"
                  onClick={handleRunWithFilters}
                  disabled={autoRunActive || jobsActive || !hasActiveFilters || visibleRunWithFiltersCount === 0}
                  title={jobsActive ? `Finish or cancel case ${activeCaseId} first` : ''}
                >
                  Run with Filters ({visibleRunWithFiltersCount})
                </button>
                <button
                  type="button"
                  className="btn-run btn-run-all"
                  onClick={handleRunAll}
                  disabled={autoRunActive || jobsActive || hasActiveFilters || pendingCases.length === 0}
                  title={jobsActive ? `Finish or cancel case ${activeCaseId} first` : ''}
                >
                  Run All ({visibleRunAllCount})
                </button>
              </div>
            </div>

            {filterCount > 0 ? (
              <div className="inbox-filter-hint">
                Showing <strong>{displayPending.length}</strong> of <strong>{pendingCases.length}</strong> pending cases
                <button type="button" className="inbox-filter-clear" onClick={() => { setFilterChannel(''); setFilterRequestedBy(''); setFilterDueDays(''); setFilterAction('') }}>
                  Clear filters
                </button>
              </div>
            ) : null}

            <div className="inbox-table-wrap">
              <table className="inbox-table">
                <thead>
                  <tr>
                    <th>Case ID</th>
                    <th>Channel</th>
                    <th>Requested By</th>
                    <th>Document</th>
                    <SortHeader col="dateReceived">Date Received</SortHeader>
                    <SortHeader col="dueDate">SLA Deadline</SortHeader>
                    <SortHeader col="daysRemaining">Days Remaining</SortHeader>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedPending.map((row) => (
                    <tr key={row.id} className={rowStatusClass(row)}>
                      <td className="case-id-cell">{row.id}</td>
                      <td>{row.channel}</td>
                      <td>{row.requestedBy}</td>
                      <td>
                        <a
                          href={getSamplePdfForCase(row)}
                          className="inbox-link"
                          onClick={(e) => {
                            e.preventDefault()
                            openPdfPreview(row)
                          }}
                        >
                          View PDF
                        </a>
                      </td>
                      <td>{row.dateReceived}</td>
                      <td>{row.dueDate}</td>
                      <td><span className={getDaysChipClass(pendingLiveDaysRemaining(row))}>{pendingLiveDaysRemaining(row) === 0 ? 'Due today' : `${pendingLiveDaysRemaining(row)}d`}</span></td>
                      <td>
                        {caseProgress[row.id] ? (
                          <span className={`progress-badge progress-badge-${caseProgress[row.id]}`}>
                            {caseProgress[row.id] === 'queued' ? 'Queued' : caseProgress[row.id] === 'processing' ? 'Processing…' : caseProgress[row.id] === 'redacting' ? 'Redacting…' : caseProgress[row.id] === 'done' ? 'Done' : 'Failed'}
                          </span>
                        ) : (
                          renderRowAction(row)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <div className="inbox-summary-grid inbox-summary-grid-completed">
              <div className="inbox-summary-card"><span className="summary-label">Completed Documents</span><strong className="summary-value summary-blue">{completedKpis ? completedKpis.docCount.toLocaleString() : '0'}</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Documents Sent to QA Validation</span><strong className="summary-value summary-amber">{completedKpis ? completedKpis.qaCount.toLocaleString() : '0'}</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Total Fields</span><strong className="summary-value summary-green">{completedKpis ? completedKpis.sumTf.toLocaleString() : '0'}</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Total Fields Redaction</span><strong className="summary-value summary-dim">{completedKpis ? completedKpis.sumRed.toLocaleString() : '0'}</strong></div>
              <div className="inbox-summary-card"><span className="summary-label">Processing Time</span><strong className="summary-value summary-blue">{completedKpis ? completedKpis.avgProc : '0'}</strong></div>
            </div>
            {completedScopeIds != null ? (
              <div className="inbox-filter-hint">
                Showing <strong>{displayCompleted.length}</strong> case{displayCompleted.length !== 1 ? 's' : ''} from your last auto-redaction run.
                <button type="button" className="inbox-filter-clear" onClick={() => setCompletedScopeIds(null)}>View all completed</button>
              </div>
            ) : null}
            <div className="inbox-table-wrap">
              <table className="inbox-table inbox-table-completed">
                <thead>
                  <tr>
                    <th>Case ID</th>
                    <th>Channel</th>
                    <th>Requested By</th>
                    <th>Original</th>
                    <th>Redacted</th>
                    <th>Completed</th>
                    <th>QA Validation</th>
                    <th>Total Fields</th>
                    <th>Total Fields Redaction</th>
                    <th>Processing Time</th>
                  </tr>
                </thead>
                <tbody>
                  {displayCompleted.map((row) => {
                    return (
                      <tr key={row.id}>
                        <td className="case-id-cell">{row.id}</td>
                        <td>{row.channel}</td>
                        <td>{row.requestedBy}</td>
                        <td><a href="#" className="inbox-link" onClick={(e) => e.preventDefault()}>View</a></td>
                        <td><a href="#" className="inbox-link" onClick={(e) => e.preventDefault()}>View</a></td>
                        <td>{row.completedDate}</td>
                        <td className="dim-cell">{row.sentForQa || <span className="dash-cell">—</span>}</td>
                        <td>{row.totalFields ?? <span className="dash-cell">—</span>}</td>
                        <td>{typeof row.totalFieldsRedaction === 'number' ? row.totalFieldsRedaction.toLocaleString() : <span className="dash-cell">—</span>}</td>
                        <td>{row.processingTime || <span className="dash-cell">—</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    )
  }

  const renderAudit = () => {
    const rows = pendingCases
      .slice(0, 4)
      .map((c) => {
        const job = caseJobs[c.id]
        if (!job?.jobId) return null
        if (job.status !== 'ready' && job.status !== 'summary') return null
        const compactJobId = `${c.id.replace('DSAR-2026-', 'J')}-${String(job.jobId).slice(0, 8)}`
        return {
          audit_row_id: c.id,
          inbox_case_id: c.id,
          display_job_id: compactJobId,
          job_id: job.jobId,
          docName: c.docName || '',
          filename: `${c.docName || '—'} (${c.id})`,
          total_pages: job.totalPages || c.totalPages || '—',
          created_at: job.startedAt ? Math.floor(job.startedAt / 1000) : 0,
          channel: c.channel || '—',
          requestedBy: c.requestedBy || '—',
          dateReceived: c.dateReceived || '—',
          dueDate: c.dueDate || '—',
          daysRemaining: pendingLiveDaysRemaining(c),
        }
      })
      .filter(Boolean)
    const allCaseMap = new Map([...pendingCases, ...completedCases].map((c) => [c.id, c]))
    const summaryLinkRows = Object.entries(auditSummaryLinksByCase)
      .map(([caseId, linkMeta]) => {
        const src = allCaseMap.get(caseId)
        if (!src || !linkMeta?.enabled) return null
        const compactJobId = `${caseId.replace('DSAR-2026-', 'J')}-summary`
        return {
          audit_row_id: caseId,
          inbox_case_id: caseId,
          display_job_id: compactJobId,
          channel: src.channel || '—',
          requestedBy: src.requestedBy || '—',
          dateReceived: src.dateReceived || '—',
          dueDate: src.dueDate || '—',
          docName: src.docName || '',
          created_at: linkMeta.updatedAt || 0,
          isSummaryLinkRow: true,
          dispatchLabel: linkMeta.dispatchLabel || 'Dispatch',
        }
      })
      .filter(Boolean)
    const mergedById = new Map()
    rows.forEach((r) => mergedById.set(r.audit_row_id, r))
    summaryLinkRows.forEach((r) => {
      const existing = mergedById.get(r.audit_row_id)
      mergedById.set(r.audit_row_id, { ...(existing || {}), ...r })
    })
    const finalRows = Array.from(mergedById.values()).sort((a, b) => (b.created_at || 0) - (a.created_at || 0))
    const viewingAuditJob = selectedCase?.channel === 'Audit' && activeJobView === selectedCase?.id && isDemo
    if (viewingAuditJob) return renderDemoContent()

    return (
      <div className="inbox-screen">
        <div className="inbox-table-wrap">
          <table className="inbox-table">
            <thead>
              <tr>
                <th>Case ID</th>
                <th>Channel</th>
                <th>Requested By</th>
                <th>Document</th>
                <th>Date Received</th>
                <th>Action</th>
                <th>Summary Report</th>
              </tr>
            </thead>
            <tbody>
              {finalRows.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">No jobs. Please click Run All to see use cases.</div>
                  </td>
                </tr>
              ) : finalRows.map((row) => (
                <tr key={row.audit_row_id}>
                  <td className="case-id-cell">{row.display_job_id}</td>
                  <td>{row.channel}</td>
                  <td>{row.requestedBy}</td>
                  <td>
                    <a
                      href={getSamplePdfForCase({ docName: row.docName })}
                      className="inbox-link"
                      onClick={(e) => {
                        e.preventDefault()
                        openPdfPreview({ docName: row.docName, id: row.inbox_case_id })
                      }}
                    >
                      View PDF
                    </a>
                  </td>
                  <td>{row.dateReceived}</td>
                  <td>
                    {caseJobs[row.audit_row_id]?.status === 'summary' ? (
                      <div className="row-action row-action-summary">
                        <span className="row-action-text">On Summary Report</span>
                        <button
                          type="button"
                          className="row-action-btn row-action-btn-summary"
                          onClick={() => openCase({
                            id: row.audit_row_id,
                            audit_row_id: row.audit_row_id,
                            inbox_case_id: row.inbox_case_id,
                            channel: row.channel,
                            requestedBy: row.requestedBy,
                            dateReceived: row.dateReceived,
                            dueDate: row.dueDate,
                            docName: row.docName,
                          }, 'summary')}
                        >
                          Open Summary
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="row-action-btn row-action-btn-review"
                        onClick={() => loadAuditJob(row)}
                        disabled={uiState === 'processing' || auditLoadingJobId === row.audit_row_id}
                      >
                        {auditLoadingJobId === row.audit_row_id ? 'Opening…' : auditVisitedJobIds[row.audit_row_id] ? 'Resume' : 'Review'}
                      </button>
                    )}
                  </td>
                  <td>
                    {auditSummaryLinksByCase[row.audit_row_id]?.enabled ? (
                      <button
                        type="button"
                        className="row-action-btn row-action-btn-summary"
                        onClick={() => {
                          const src = allCaseMap.get(row.audit_row_id) || row
                          setSelectedCase({
                            id: row.audit_row_id,
                            channel: src.channel || 'Audit',
                            requestedBy: src.requestedBy || '—',
                            dateReceived: src.dateReceived || '—',
                            dueDate: src.dueDate || '—',
                            docName: src.docName || '',
                          })
                          setShowSummary(true)
                          setIsDemo(false)
                          setActiveNav('audit')
                        }}
                      >
                        Open Summary
                      </button>
                    ) : (
                      <span className="dash-cell">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  const dashboardPendingCases = useMemo(
    () => pendingCases.filter((c) => {
      const status = caseJobs[c.id]?.status
      return !(status === 'ready' || status === 'summary' || status === 'error')
    }),
    [pendingCases, caseJobs],
  )

  const renderContent = () => {
    if (showSummary) return renderSummaryReport()
    if (activeNav === 'audit') return renderAudit()
    if (isDemo) return renderDemoContent()
    if (activeNav === 'inbox') return renderInbox()
    if (activeNav === 'dashboard') return (
      <Dashboard pendingCases={dashboardPendingCases} completedCases={completedCases} mode="auto" />
    )
    if (activeNav === 'settings') return <Settings />
    return null
  }

  // ── Main render ──
  return (
    <div className="app-shell">
      {/* Toast */}
      {toastMessage ? <div className="toast-notification">{toastMessage}</div> : null}

      {/* Confirm dialog */}
      {showConfirmDialog ? (
        <div className="modal-overlay">
          <div className="modal-box confirm-dialog">
            <h3>Confirm Auto-Redaction</h3>
            <p>You are about to auto-redact <strong>{pendingRunCases.length}</strong> case{pendingRunCases.length !== 1 ? 's' : ''}. Proceed?</p>
            <div className="modal-actions">
              <button type="button" className="modal-btn modal-btn-cancel" onClick={() => setShowConfirmDialog(false)}>Cancel</button>
              <button
                type="button"
                className="modal-btn modal-btn-primary"
                onClick={() => {
                  setShowConfirmDialog(false)
                  runBatchCases(pendingRunCases)
                }}
              >
                Proceed
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Cancel-job confirmation */}
      {cancelConfirmOpen ? (
        <div className="modal-overlay">
          <div className="modal-box confirm-dialog">
            <h3>Discard this redaction?</h3>
            <p>
              Cancelling will stop processing for case <strong>{selectedCase?.id ?? '—'}</strong> and discard its results.
              This cannot be undone.
            </p>
            <div className="modal-actions">
              <button type="button" className="modal-btn modal-btn-cancel" onClick={() => setCancelConfirmOpen(false)}>Keep running</button>
              <button
                type="button"
                className="modal-btn modal-btn-danger"
                onClick={() => { setCancelConfirmOpen(false); clearAll() }}
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Case detail modal — opens when "Review" clicked in inbox */}
      {reviewDetailCase ? (() => {
        const c = reviewDetailCase
        const x = getCaseExtras(c)
        return (
          <div className="modal-overlay" onClick={() => setReviewDetailCase(null)}>
            <div className="modal-box case-detail-modal" onClick={(e) => e.stopPropagation()}>
              <div className="case-detail-header">
                <div className="case-detail-title">
                  <span className="case-detail-eyebrow">Case Review</span>
                  <h3>{c.id}</h3>
                </div>
                <button type="button" className="case-detail-close" onClick={() => setReviewDetailCase(null)}>×</button>
              </div>

              <div className="case-detail-body">
                <div className="case-detail-section">
                  <span className="case-detail-section-label">Case Details</span>
                  <div className="case-detail-grid">
                    <div className="case-detail-row"><span className="case-detail-label">Channel</span><span className="case-detail-value">{c.channel}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Requested By</span><span className="case-detail-value">{c.requestedBy}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Date Received</span><span className="case-detail-value">{c.dateReceived}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">SLA Deadline</span><span className="case-detail-value">{c.dueDate}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Days Remaining</span><span className="case-detail-value"><span className={getDaysChipClass(pendingLiveDaysRemaining(c))}>{pendingLiveDaysRemaining(c) === 0 ? 'Due today' : `${pendingLiveDaysRemaining(c)}d`}</span></span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Priority</span><span className="case-detail-value"><span className={`case-priority-chip case-priority-${x.priority.toLowerCase()}`}>{x.priority}</span></span></div>
                  </div>
                </div>

                <div className="case-detail-section">
                  <span className="case-detail-section-label">DSAR Request</span>
                  <div className="case-detail-grid">
                    <div className="case-detail-row"><span className="case-detail-label">Request Type</span><span className="case-detail-value"><span className="case-request-pill">{x.requestType}</span></span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Submitted Via</span><span className="case-detail-value">{x.submittedVia}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Customer Reference</span><span className="case-detail-value case-detail-mono">{x.customerRef}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Customer Email</span><span className="case-detail-value case-detail-mono">{x.customerEmail}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Customer Phone</span><span className="case-detail-value case-detail-mono">{x.customerPhone}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">ID Verified</span><span className="case-detail-value">{x.idVerified ? <span className="case-detail-ok">✓ Verified</span> : <span className="case-detail-warn">⚠ Pending</span>}</span></div>
                  </div>
                </div>

                <div className="case-detail-section">
                  <span className="case-detail-section-label">Document</span>
                  <div className="case-detail-grid">
                    <div className="case-detail-row"><span className="case-detail-label">File Name</span><span className="case-detail-value case-detail-mono">{x.docName}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Pages (est.)</span><span className="case-detail-value">{x.estPages} pages</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">File Size</span><span className="case-detail-value">{x.fileSize}</span></div>
                    <div className="case-detail-row"><span className="case-detail-label">Consent Form</span><span className="case-detail-value">{x.consentSigned ? <span className="case-detail-ok">✓ Signed (Digital)</span> : <span className="case-detail-warn">— Missing</span>}</span></div>
                  </div>
                </div>

                <div className="case-detail-section">
                  <span className="case-detail-section-label">Handling Notes</span>
                  <p className="case-detail-notes">{x.notes}</p>
                </div>
              </div>

              <div className="case-detail-footer">
                <button type="button" className="case-detail-cancel" onClick={() => setReviewDetailCase(null)}>Cancel</button>
                <button
                  type="button"
                  className="case-detail-start"
                  onClick={() => { setReviewDetailCase(null); handleManualReview(c) }}
                >
                  Upload &amp; Start Redaction →
                </button>
              </div>
            </div>
          </div>
        )
      })() : null}

      {/* PDF preview modal */}
      {pdfPreviewUrl ? (
        <div className="modal-overlay" onClick={() => setPdfPreviewUrl('')}>
          <div className="modal-box pdf-preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{pdfPreviewTitle}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setPdfPreviewUrl('')}>×</button>
            </div>
            <div className="pdf-preview-frame-wrap">
              <iframe title="PDF Preview" src={pdfPreviewUrl} className="pdf-preview-frame" />
            </div>
          </div>
        </div>
      ) : null}

      {/* Email form */}
      {showEmailForm ? (
        <div className="modal-overlay">
          <div className="modal-box email-form-modal">
            <div className="modal-header">
              <h3>Send via Email</h3>
              <button type="button" className="modal-close-btn" onClick={() => setShowEmailForm(false)}>×</button>
            </div>
            <div className="email-form-body">
              <label className="email-label">To</label>
              <input className="email-input" type="email" value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="recipient@example.com" />
              <label className="email-label">Subject</label>
              <input className="email-input" type="text" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} />
              <label className="email-label">Note (optional)</label>
              <textarea className="email-textarea" value={emailNote} onChange={(e) => setEmailNote(e.target.value)} rows={3} placeholder="Add a note..." />
            </div>
            <div className="modal-actions">
              <button type="button" className="modal-btn modal-btn-cancel" onClick={() => setShowEmailForm(false)}>Cancel</button>
              <button type="button" className="modal-btn modal-btn-primary" onClick={handleSendEmail}>Send</button>
            </div>
          </div>
        </div>
      ) : null}

      <header className="app-header">
        <div className="app-header-logo">
          <img className="header-logo" src={FIRSTSOURCE_LOGO_URL} alt="Firstsource logo" />
        </div>
        <div className="app-header-title">
          <h2>DSAR – Data Subject Access Request</h2>
        </div>
        <div className="app-header-agent">
          <div className="app-header-agent-avatar">{AGENT_NAME.split(' ').map(s => s[0]).join('').slice(0, 2)}</div>
          <div className="app-header-agent-text">
            <span className="app-header-agent-name">{AGENT_NAME}</span>
            <span className="app-header-agent-id">{AGENT_ID}</span>
          </div>
        </div>
      </header>

      <div className="app-body">
        <nav className={`sidebar ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
          <div className="sidebar-nav">
            {[
              { key: 'inbox', label: 'Inbox', Icon: InboxIcon },
              { key: 'dashboard', label: 'Dashboard', Icon: DashboardIcon },
              { key: 'audit', label: 'QA-Audit', Icon: AuditIcon },
              { key: 'settings', label: 'Settings', Icon: SettingsIcon },
            ].map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                className={`sidebar-item ${activeNav === key && !isDemo && !showSummary ? 'sidebar-item-active' : ''}`}
                onClick={() => {
                  if (selectedCase?.channel === 'Audit' && selectedCase?.id) {
                    setAuditLastViewByCase((prev) => ({ ...prev, [selectedCase.id]: showSummary ? 'summary' : 'redaction' }))
                  }
                  if (key === 'audit') {
                    setActiveJobView(null)
                    setSelectedCase(null)
                  }
                  setActiveNav(key)
                  setIsDemo(false)
                  setShowSummary(false)
                }}
                title={label}
              >
                <span className="sidebar-icon"><Icon /></span>
                <span className="sidebar-label">{label}</span>
              </button>
            ))}
          </div>
          <button type="button" className="sidebar-collapse-btn" onClick={() => setSidebarCollapsed((v) => !v)} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <span className="sidebar-collapse-arrow">{sidebarCollapsed ? '›' : '‹'}</span>
            <span className="sidebar-label">Collapse</span>
          </button>
        </nav>

        <main className={`content-area ${isDemo || showSummary ? 'content-area-demo' : ''}`}>
          {renderContent()}
        </main>
      </div>
    </div>
  )
}

export default App
