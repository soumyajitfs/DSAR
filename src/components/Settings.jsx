import { useState, useEffect, useRef } from 'react'

const SETTINGS_STORAGE_KEY = 'dsar-settings'
const loadSavedSettings = () => {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch { return {} }
}

const QA_TEAMS          = ['Alpha QA', 'Beta QA', 'Gamma QA', 'Compliance QA']
const DEPLOYMENTS       = ['Gemma', 'Lama', 'gpt-4o', 'gpt-4o-mini', 'Custom']
const SAMPLING_STRATS   = ['Random', 'Confidence-Based']
const DESTINATIONS      = ['SharePoint', 'Email', 'Both']
const OUTPUT_DPI_OPTS   = [150, 200, 300]
const REDACT_MODES      = ['Default to Redact', 'Default to Keep']
const BATCH_SIZES       = [5, 10, 15, 20]
const LOG_LEVELS        = ['Error', 'Warn', 'Info', 'Debug']

// ── Hint text ─────────────────────────────────────────────────────

const Hint = ({ children }) => (
  <span className="sett-hint">{children}</span>
)

// ── Field primitives ──────────────────────────────────────────────

function SliderField({ label, hint, value, min, max, step, format, onChange, accent = 'blue' }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="sett-field">
      <div className="sett-field-header">
        <span className="sett-label">{label}</span>
        <span className={`sett-slider-val sett-sliderval-${accent}`}>{format(value)}</span>
      </div>
      {hint && <Hint>{hint}</Hint>}
      <div className="sett-slider-wrap">
        <input
          type="range"
          className={`sett-slider sett-slider-${accent}`}
          min={min} max={max} step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          style={{ '--sett-pct': `${pct}%` }}
        />
        <div className="sett-slider-bounds">
          <span>{format(min)}</span>
          <span>{format(max)}</span>
        </div>
      </div>
    </div>
  )
}

function NumberField({ label, hint, value, min, max, suffix, onChange }) {
  return (
    <div className="sett-field">
      <span className="sett-label">{label}</span>
      {hint && <Hint>{hint}</Hint>}
      <div className="sett-number-wrap">
        <input
          type="number"
          className="sett-number-input"
          min={min} max={max}
          value={value}
          onChange={e => onChange(Number(e.target.value))}
        />
        {suffix && <span className="sett-number-suffix">{suffix}</span>}
      </div>
    </div>
  )
}

function SelectField({ label, hint, value, options, onChange }) {
  return (
    <div className="sett-field">
      <span className="sett-label">{label}</span>
      {hint && <Hint>{hint}</Hint>}
      <select className="sett-select" value={value} onChange={e => onChange(e.target.value)}>
        {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
      </select>
    </div>
  )
}

function TextField({ label, hint, value, onChange, placeholder = '', fullWidth = true }) {
  return (
    <div className={`sett-field ${fullWidth ? 'sett-field-full' : ''}`.trim()}>
      <span className="sett-label">{label}</span>
      {hint && <Hint>{hint}</Hint>}
      <input
        type="text"
        className="sett-text-input"
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  )
}

function RadioField({ label, hint, value, options, onChange }) {
  return (
    <div className="sett-field">
      <span className="sett-label">{label}</span>
      {hint && <Hint>{hint}</Hint>}
      <div className="sett-radio-group">
        {options.map(opt => (
          <label key={opt.value} className={`sett-radio-pill ${value === opt.value ? 'sett-radio-active' : ''}`}>
            <input
              type="radio"
              name={label}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="sett-radio-hidden"
            />
            {opt.label}
          </label>
        ))}
      </div>
    </div>
  )
}

function ToggleField({ label, description, value, onChange }) {
  return (
    <div className="sett-field sett-field-toggle">
      <div className="sett-toggle-text">
        <span className="sett-label">{label}</span>
        {description && <span className="sett-toggle-desc">{description}</span>}
      </div>
      <button
        type="button"
        className={`sett-toggle ${value ? 'sett-toggle-on' : ''}`}
        onClick={() => onChange(!value)}
        aria-pressed={value}
      >
        <span className="sett-toggle-thumb" />
      </button>
    </div>
  )
}

// ── Section card wrapper ──────────────────────────────────────────

function Section({ num, label, description, accent, children }) {
  return (
    <div className="sett-card">
      <div className={`sett-card-header sett-hdr-${accent}`}>
        <span className="sett-card-num">{num}</span>
        <div className="sett-card-header-text">
          <span className="sett-card-label">{label}</span>
          {description && <span className="sett-card-desc">{description}</span>}
        </div>
      </div>
      <div className="sett-card-body">
        <div className="sett-grid">{children}</div>
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────

export default function Settings() {
  // Read any previously-saved settings from localStorage on first mount
  const [saved] = useState(() => loadSavedSettings())
  const pick = (key, fallback) => (saved[key] !== undefined ? saved[key] : fallback)

  // Section 1 — Pipeline
  const [dpi,           setDpi]           = useState(pick('dpi', 350))
  const [confidence,    setConfidence]    = useState(pick('confidence', 0.70))
  const [pageTimeout,   setPageTimeout]   = useState(pick('pageTimeout', 120))
  const [maxRetries,    setMaxRetries]    = useState(pick('maxRetries', 3))
  const [batchSize,     setBatchSize]     = useState(pick('batchSize', 10))
  const [maxConcurrent, setMaxConcurrent] = useState(pick('maxConcurrent', 3))
  const [defaultRedact, setDefaultRedact] = useState(pick('defaultRedact', 'Default to Redact'))

  // Section 2 — Model
  const [deployment,    setDeployment]    = useState(pick('deployment', 'Gemma'))
  const [temperature,   setTemperature]   = useState(pick('temperature', 0.0))
  const [maxTokens,     setMaxTokens]     = useState(pick('maxTokens', 16384))
  const [apiVersion,    setApiVersion]    = useState(pick('apiVersion', '2024-12-01-preview'))

  // Section 3 — OCR & Preprocessing
  const [ocrPoolSize,   setOcrPoolSize]   = useState(pick('ocrPoolSize', 2))
  const [enhanceContrast, setEnhanceContrast] = useState(pick('enhanceContrast', true))
  const [deskew,        setDeskew]        = useState(pick('deskew', false))

  // Section 4 — QA
  const [qaRate,        setQaRate]        = useState(pick('qaRate', 10))
  const [qaStrategy,    setQaStrategy]    = useState(pick('qaStrategy', 'Random'))
  const [qaTeam,        setQaTeam]        = useState(pick('qaTeam', 'Alpha QA'))

  // Section 5 — Output
  const [outputDpi,     setOutputDpi]     = useState(pick('outputDpi', 200))
  const [wmarkDraft,    setWmarkDraft]    = useState(pick('wmarkDraft', 'DRAFT — DO NOT DISTRIBUTE'))
  const [wmarkFinal,    setWmarkFinal]    = useState(pick('wmarkFinal', 'CONFIDENTIAL — Firstsource Solutions'))
  const [annotated,     setAnnotated]     = useState(pick('annotated', true))
  const [keepArtifacts, setKeepArtifacts] = useState(pick('keepArtifacts', false))

  // Section 6 — Dispatch
  const [destination,   setDestination]   = useState(pick('destination', 'SharePoint'))
  const [spUrl,         setSpUrl]         = useState(pick('spUrl', 'https://firstsource.sharepoint.com/sites/dsar-vault'))
  const [emailRecips,   setEmailRecips]   = useState(pick('emailRecips', 'dsar-team@firstsource.com, compliance@firstsource.com'))
  const [attachReport,  setAttachReport]  = useState(pick('attachReport', true))
  const [autoDispatch,  setAutoDispatch]  = useState(pick('autoDispatch', false))

  // Section 7 — Logging
  const [logLevel,      setLogLevel]      = useState(pick('logLevel', 'Info'))
  const [auditLog,      setAuditLog]      = useState(pick('auditLog', true))
  const [jobTtl,        setJobTtl]        = useState(pick('jobTtl', 3600))

  // Track unsaved changes via JSON snapshot of every field
  const snapshot = JSON.stringify({
    dpi, confidence, pageTimeout, maxRetries, batchSize, maxConcurrent, defaultRedact,
    deployment, temperature, maxTokens, apiVersion,
    ocrPoolSize, enhanceContrast, deskew,
    qaRate, qaStrategy, qaTeam,
    outputDpi, wmarkDraft, wmarkFinal, annotated, keepArtifacts,
    destination, spUrl, emailRecips, attachReport, autoDispatch,
    logLevel, auditLog, jobTtl,
  })
  const initialSnapshotRef = useRef(null)
  const [savedToast, setSavedToast] = useState(false)
  useEffect(() => { if (initialSnapshotRef.current === null) initialSnapshotRef.current = snapshot }, [snapshot])
  const dirty = initialSnapshotRef.current !== null && initialSnapshotRef.current !== snapshot

  const handleSaveAndClose = () => {
    try { localStorage.setItem(SETTINGS_STORAGE_KEY, snapshot) } catch { /* ignore */ }
    initialSnapshotRef.current = snapshot
    setSavedToast(true)
    setTimeout(() => setSavedToast(false), 2400)
  }

  const handleDiscard = () => {
    // Reset every field to its initial value by reloading the page-level component state
    if (initialSnapshotRef.current) {
      const v = JSON.parse(initialSnapshotRef.current)
      setDpi(v.dpi); setConfidence(v.confidence); setPageTimeout(v.pageTimeout); setMaxRetries(v.maxRetries)
      setBatchSize(v.batchSize); setMaxConcurrent(v.maxConcurrent); setDefaultRedact(v.defaultRedact)
      setDeployment(v.deployment); setTemperature(v.temperature); setMaxTokens(v.maxTokens); setApiVersion(v.apiVersion)
      setOcrPoolSize(v.ocrPoolSize); setEnhanceContrast(v.enhanceContrast); setDeskew(v.deskew)
      setQaRate(v.qaRate); setQaStrategy(v.qaStrategy); setQaTeam(v.qaTeam)
      setOutputDpi(v.outputDpi); setWmarkDraft(v.wmarkDraft); setWmarkFinal(v.wmarkFinal)
      setAnnotated(v.annotated); setKeepArtifacts(v.keepArtifacts)
      setDestination(v.destination); setSpUrl(v.spUrl); setEmailRecips(v.emailRecips)
      setAttachReport(v.attachReport); setAutoDispatch(v.autoDispatch)
      setLogLevel(v.logLevel); setAuditLog(v.auditLog); setJobTtl(v.jobTtl)
    }
  }

  return (
    <div className="sett-root">

      <div className="sett-body">

        <Section num="01" label="Pipeline" accent="blue"
          description="Core redaction pipeline parameters — DPI, confidence thresholds, and concurrency limits.">
          <SliderField
            label="Default DPI"
            hint="Resolution for PDF-to-image conversion. Higher = better OCR but slower processing."
            value={dpi} min={150} max={600} step={50}
            format={v => `${v} dpi`}
            onChange={setDpi}
          />
          <SliderField
            label="Confidence Threshold"
            hint="Minimum LLM confidence to auto-apply a redaction. Boxes below this are flagged for review."
            value={confidence} min={0} max={1} step={0.05}
            format={v => v.toFixed(2)}
            onChange={setConfidence}
          />
          <NumberField
            label="Page Timeout"
            hint="Max seconds to wait for a single page before marking it as failed."
            value={pageTimeout} min={10} max={600}
            suffix="seconds"
            onChange={setPageTimeout}
          />
          <NumberField
            label="Max Retries on Failure"
            hint="Number of LLM retry attempts on invalid JSON or timeout before defaulting to redact."
            value={maxRetries} min={0} max={10}
            onChange={setMaxRetries}
          />
          <SelectField
            label="Batch Size"
            hint="OCR boxes sent per LLM call. Larger batches reduce API calls but increase per-call latency."
            value={String(batchSize)}
            options={BATCH_SIZES.map(String)}
            onChange={v => setBatchSize(Number(v))}
          />
          <NumberField
            label="Max Concurrent Batches"
            hint="Parallel LLM requests per page. Higher = faster but costs more tokens."
            value={maxConcurrent} min={1} max={8}
            onChange={setMaxConcurrent}
          />
          <SelectField
            label="Failure Behaviour"
            hint="When LLM fails after all retries, default to redacting (safe) or keeping (risky) the box."
            value={defaultRedact}
            options={REDACT_MODES}
            onChange={setDefaultRedact}
          />
        </Section>

        <Section num="02" label="Model" accent="orange"
          description="Azure OpenAI deployment and inference parameters.">
          <SelectField
            label="Deployment Name"
            hint="Azure OpenAI model deployment. Changing this affects accuracy, cost, and latency."
            value={deployment}
            options={DEPLOYMENTS}
            onChange={setDeployment}
          />
          <SliderField
            label="Temperature"
            hint="LLM sampling temperature. Use 0 for deterministic redaction decisions."
            value={temperature} min={0} max={1} step={0.05}
            format={v => v.toFixed(2)}
            onChange={setTemperature}
            accent="orange"
          />
          <NumberField
            label="Max Output Tokens"
            hint="Maximum tokens the LLM can generate per response. Must accommodate full decision JSON."
            value={maxTokens} min={1024} max={32768}
            suffix="tokens"
            onChange={setMaxTokens}
          />
          <TextField
            label="API Version"
            hint="Azure OpenAI API version string. Change only if directed by Azure documentation."
            value={apiVersion}
            onChange={setApiVersion}
            placeholder="YYYY-MM-DD-preview"
          />
        </Section>

        <Section num="03" label="OCR & Preprocessing" accent="blue"
          description="DocTR model pool and image preprocessing before OCR extraction.">
          <NumberField
            label="OCR Pool Size"
            hint="Number of DocTR model instances loaded in memory for parallel OCR. More = faster but uses more RAM."
            value={ocrPoolSize} min={1} max={4}
            suffix="instances"
            onChange={setOcrPoolSize}
          />
          <ToggleField
            label="Background Normalisation"
            description="Apply CLAHE contrast enhancement and Gaussian normalisation before OCR to improve text extraction."
            value={enhanceContrast}
            onChange={setEnhanceContrast}
          />
          <ToggleField
            label="Auto-Deskew"
            description="Automatically correct skewed/rotated scans using homography detection. May add 1–2s per page."
            value={deskew}
            onChange={setDeskew}
          />
        </Section>

        <Section num="04" label="Quality Assurance" accent="orange"
          description="Sampling rules for human QA review of completed redactions.">
          <SliderField
            label="QA Sampling Rate"
            hint="Percentage of completed cases randomly routed to the QA team for secondary review."
            value={qaRate} min={0} max={100} step={5}
            format={v => `${v}%`}
            onChange={setQaRate}
            accent="orange"
          />
          <SelectField
            label="Sampling Strategy"
            hint="Random selects uniformly. Confidence-Based prioritises cases with low-confidence decisions."
            value={qaStrategy}
            options={SAMPLING_STRATS}
            onChange={setQaStrategy}
          />
          <SelectField
            label="Assigned QA Team"
            hint="QA team that receives flagged cases. Team routing is managed in the admin panel."
            value={qaTeam}
            options={QA_TEAMS}
            onChange={setQaTeam}
          />
          <div className="sett-subsection">
            <span className="sett-subsection-title">Dispatch QA Samples</span>
            <span className="sett-subsection-desc">where do you want to dispatch your QA samples after audit</span>
          </div>
          <SelectField
            label="Default Destination"
            hint="Primary dispatch channel for QA-approved cases. Mirrors Dispatch settings."
            value={destination}
            options={DESTINATIONS}
            onChange={setDestination}
          />
          <TextField
            label="SharePoint URL"
            hint="Document library URL for QA-approved redacted output. Mirrors Dispatch settings."
            value={spUrl}
            onChange={setSpUrl}
            placeholder="https://..."
            fullWidth={false}
          />
          <TextField
            label="Default Email Recipient(s)"
            hint="Comma-separated recipients for QA-approved outputs. Mirrors Dispatch settings."
            value={emailRecips}
            onChange={setEmailRecips}
            placeholder="Comma-separated email addresses"
            fullWidth={false}
          />
        </Section>

        <Section num="05" label="Output" accent="blue"
          description="Redacted PDF generation — resolution, watermarks, and artifact retention.">
          <RadioField
            label="Output DPI"
            hint="Resolution of the final redacted PDF. Higher DPI preserves detail but increases file size."
            value={outputDpi}
            options={OUTPUT_DPI_OPTS.map(v => ({ label: `${v} dpi`, value: v }))}
            onChange={setOutputDpi}
          />
          <TextField
            label="Watermark — Draft"
            hint="Text overlaid on redacted PDFs before final review approval."
            value={wmarkDraft}
            onChange={setWmarkDraft}
          />
          <TextField
            label="Watermark — Final"
            hint="Text overlaid on the dispatched PDF after all reviews are complete."
            value={wmarkFinal}
            onChange={setWmarkFinal}
          />
          <ToggleField
            label="Include Annotated Version"
            description="Attach a bounding-box annotated PDF alongside the redacted output for audit purposes."
            value={annotated}
            onChange={setAnnotated}
          />
          <ToggleField
            label="Keep Intermediate Artifacts"
            description="Retain per-page OCR boxes, classification JSON, and spatial layout files in the output directory."
            value={keepArtifacts}
            onChange={setKeepArtifacts}
          />
        </Section>

        <Section num="06" label="Dispatch" accent="orange"
          description="Where and how redacted documents are delivered after review.">
          <SelectField
            label="Default Destination"
            hint="Primary dispatch channel. 'Both' sends to SharePoint and email simultaneously."
            value={destination}
            options={DESTINATIONS}
            onChange={setDestination}
          />
          <TextField
            label="SharePoint URL"
            hint="Document library URL where redacted PDFs and summary reports are uploaded."
            value={spUrl}
            onChange={setSpUrl}
            placeholder="https://..."
          />
          <TextField
            label="Default Email Recipient(s)"
            hint="Comma-separated addresses that receive the redacted output and case summary."
            value={emailRecips}
            onChange={setEmailRecips}
            placeholder="Comma-separated email addresses"
          />
          <ToggleField
            label="Attach Summary Report"
            description="Include a one-page PDF with case metadata, confusion matrix, and audit trail."
            value={attachReport}
            onChange={setAttachReport}
          />
          <ToggleField
            label="Auto-Dispatch on Review Complete"
            description="Automatically dispatch to the default destination when all pages pass review. Skips manual confirm."
            value={autoDispatch}
            onChange={setAutoDispatch}
          />
        </Section>

        <Section num="07" label="Input source" accent="orange"
          description="Where and how source documents are collected before review.">
          <SelectField
            label="Default Source"
            hint="Primary source channel for incoming QA sample documents."
            value={destination}
            options={['SharePoint']}
            onChange={setDestination}
          />
          <TextField
            label="SharePoint URL"
            hint="Document library URL where redacted PDFs and summary reports are uploaded."
            value={spUrl}
            onChange={setSpUrl}
            placeholder="https://..."
          />
        </Section>

        <Section num="08" label="Logging & Retention" accent="blue"
          description="Server-side logging verbosity and job data lifecycle.">
          <SelectField
            label="Log Level"
            hint="Controls console output verbosity. Debug includes per-box LLM request/response payloads."
            value={logLevel}
            options={LOG_LEVELS}
            onChange={setLogLevel}
          />
          <NumberField
            label="Job TTL"
            hint="Seconds before completed jobs and their files are auto-purged from the server."
            value={jobTtl} min={300} max={86400}
            suffix="seconds"
            onChange={setJobTtl}
          />
          <ToggleField
            label="Audit Logging"
            description="Write a tamper-evident log of every review action (accept, reject, override) with timestamps and agent ID."
            value={auditLog}
            onChange={setAuditLog}
          />
        </Section>

      </div>

      {/* Floating save bar — appears when unsaved changes exist */}
      {dirty && (
        <div className="sett-save-bar">
          <span className="sett-save-bar-text">
            <span className="sett-save-bar-dot" />
            You have unsaved changes
          </span>
          <div className="sett-save-bar-actions">
            <button type="button" className="sett-save-bar-discard" onClick={handleDiscard}>Discard</button>
            <button type="button" className="sett-save-bar-save" onClick={handleSaveAndClose}>Save &amp; Close</button>
          </div>
        </div>
      )}

      {/* Brief toast confirming save */}
      {savedToast && (
        <div className="sett-saved-toast">✓ Settings saved</div>
      )}
    </div>
  )
}
