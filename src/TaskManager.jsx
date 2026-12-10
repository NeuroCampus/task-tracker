import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import {
  Plus,
  Search,
  Sun,
  Moon,
  Calendar as CalIcon,
  Clock,
  X,
  Check,
  Pencil,
  Trash2,
  Tag as TagIcon,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Bell,
  BellOff,
  List as ListIcon,
  Columns,
  Table as TableIcon,
  ArrowUpDown,
  GripVertical,
  LogOut,
  Download,
} from 'lucide-react'
import ExcelJS from 'exceljs'

// ===========================================================================
// Constants
// ===========================================================================
const TASKS_KEY = 'tasks:v1'
const PREFS_KEY = 'prefs:v1'

const PRIORITIES = ['high', 'medium', 'low']
const PRIORITY_COLOR = { high: '#ef4444', medium: '#f59e0b', low: '#22c55e' }
const STATUSES = ['todo', 'inprogress', 'completed']
const STATUS_LABEL = { todo: 'To Do', inprogress: 'In Progress', completed: 'Completed' }

const TAG_PALETTE = [
  '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b',
  '#10b981', '#06b6d4', '#3b82f6', '#84cc16', '#f43f5e',
]

const ACCENT = 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)'

// ===========================================================================
// Small helpers
// ===========================================================================
const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

const pad = (n) => String(n).padStart(2, '0')

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// A task's due *date* has arrived if it is today or in the past.
function dueArrived(task) {
  if (!task.dueDate) return false
  return task.dueDate <= todayStr()
}

// Full due timestamp (date + optional time) as a Date, or null.
function dueDateTime(task) {
  if (!task.dueDate) return null
  const [y, m, d] = task.dueDate.split('-').map(Number)
  const [hh, mm] = (task.dueTime || '23:59').split(':').map(Number)
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0)
}

function isOverdue(task) {
  if (task.status === 'completed') return false
  const dt = dueDateTime(task)
  if (!dt) return false
  return dt.getTime() < Date.now()
}

function formatTime12h(hhmm) {
  if (!hhmm) return ''
  const [hStr, mStr] = hhmm.split(':')
  let h = parseInt(hStr, 10)
  const m = mStr || '00'
  if (Number.isNaN(h)) return hhmm
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${h}:${m} ${ampm}`
}

function formatDue(task) {
  if (!task.dueDate) return ''
  const [y, m, d] = task.dueDate.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const opts = { month: 'short', day: 'numeric' }
  if (y !== new Date().getFullYear()) opts.year = 'numeric'
  let s = dt.toLocaleDateString(undefined, opts)
  if (task.dueTime) s += ` · ${formatTime12h(task.dueTime)}`
  return s
}

function hashIndex(str, mod) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0
  return Math.abs(h) % mod
}

// ===========================================================================
// Storage hook: load, save, realtime-subscribe, echo suppression.
// ===========================================================================
function useSyncedState(storageProp) {
  const [tasks, setTasks] = useState([])
  const [prefs, setPrefs] = useState({
    dark: false,
    view: 'board',
    tagColors: {},
    notify: false,
  })
  const [loaded, setLoaded] = useState(false)

  // Last string we wrote per key — used to ignore our own realtime echoes.
  const lastSaved = useRef({})
  const ready = useRef(false)

  // Initial load + subscription.
  useEffect(() => {
    const storage = storageProp || window.storage
    if (!storage) {
      setLoaded(true)
      return
    }
    let alive = true

    ;(async () => {
      const [t, p] = await Promise.all([
        storage.get(TASKS_KEY),
        storage.get(PREFS_KEY),
      ])
      if (!alive) return
      if (t) {
        lastSaved.current[TASKS_KEY] = t
        try {
          setTasks(JSON.parse(t))
        } catch {}
      }
      if (p) {
        lastSaved.current[PREFS_KEY] = p
        try {
          setPrefs((cur) => ({ ...cur, ...JSON.parse(p) }))
        } catch {}
      }
      setLoaded(true)
      // Allow saves only after the first state settles.
      requestAnimationFrame(() => {
        if (alive) ready.current = true
      })
    })()

    const unsub = storage.subscribe(({ key, value }) => {
      if (value == null) {
        if (key === TASKS_KEY) {
          lastSaved.current[TASKS_KEY] = '[]'
          setTasks([])
        }
        return
      }
      if (value === lastSaved.current[key]) return // our own echo
      lastSaved.current[key] = value
      try {
        if (key === TASKS_KEY) setTasks(JSON.parse(value))
        else if (key === PREFS_KEY)
          setPrefs((cur) => ({ ...cur, ...JSON.parse(value) }))
      } catch {}
    })

    return () => {
      alive = false
      ready.current = false
      if (unsub) unsub()
    }
  }, [storageProp])

  // Persist tasks.
  useEffect(() => {
    if (!ready.current) return
    const storage = storageProp || window.storage
    const s = JSON.stringify(tasks)
    if (s === lastSaved.current[TASKS_KEY]) return
    lastSaved.current[TASKS_KEY] = s
    storage?.set(TASKS_KEY, s)
  }, [tasks, storageProp])

  // Persist prefs.
  useEffect(() => {
    if (!ready.current) return
    const storage = storageProp || window.storage
    const s = JSON.stringify(prefs)
    if (s === lastSaved.current[PREFS_KEY]) return
    lastSaved.current[PREFS_KEY] = s
    storage?.set(PREFS_KEY, s)
  }, [prefs, storageProp])

  return { tasks, setTasks, prefs, setPrefs, loaded }
}

// ===========================================================================
// Theme
// ===========================================================================
function themeVars(dark) {
  return dark
    ? {
        '--bg': '#0b0b12',
        '--bg2': 'radial-gradient(1200px 700px at 85% -10%, rgba(139,92,246,0.16), transparent), radial-gradient(900px 600px at 0% 0%, rgba(99,102,241,0.12), transparent), #0b0b12',
        '--panel': 'rgba(255,255,255,0.04)',
        '--panel2': 'rgba(255,255,255,0.06)',
        '--text': '#e7e7ef',
        '--muted': 'rgba(231,231,239,0.55)',
        '--border': 'rgba(255,255,255,0.10)',
        '--border2': 'rgba(255,255,255,0.16)',
        '--shadow': '0 14px 40px rgba(0,0,0,0.45)',
        '--chip': 'rgba(255,255,255,0.07)',
        // Opaque surface for floating popovers (calendar, menus, modal) so
        // the page doesn't show through the translucent --panel.
        '--pop': '#1a1a26',
      }
    : {
        '--bg': '#f6f8fc',
        '--bg2':
          'radial-gradient(1100px 600px at 85% -10%, rgba(30,34,170,0.08), transparent), radial-gradient(900px 550px at 5% 0%, rgba(59,130,246,0.08), transparent), #f6f8fc',
        '--panel': 'rgba(255,255,255,0.86)',
        '--panel2': 'rgba(255,255,255,0.95)',
        '--text': '#111827',
        '--muted': 'rgba(17,24,39,0.58)',
        '--border': 'rgba(15,23,42,0.08)',
        '--border2': 'rgba(15,23,42,0.15)',
        '--shadow': '0 10px 32px rgba(15,23,42,0.06)',
        '--chip': 'rgba(30,34,170,0.08)',
        '--pop': '#ffffff',
      }
}

// ===========================================================================
// Main component
// ===========================================================================
export default function TaskManager({ storage, userEmail, onSignOut }) {
  const { tasks, setTasks, prefs, setPrefs, loaded } = useSyncedState(storage)

  const [statusFilter, setStatusFilter] = useState('all') // all|today|upcoming|inprogress|completed
  const [categoryFilter, setCategoryFilter] = useState(null)
  const [tagFilter, setTagFilter] = useState(null)
  const [dateFilter, setDateFilter] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null) // task being edited in modal
  const [confirmState, setConfirmState] = useState(null) // shadcn-style AlertDialog state
  const [toast, setToast] = useState(null) // shadcn-style Toast notification
  const toastTimerRef = useRef(null)
  const notifiedRef = useRef(new Set())

  const playAlertSound = useCallback((type = 'info') => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(type === 'warning' ? 660 : 587.33, now)
      osc.frequency.setValueAtTime(type === 'warning' ? 880 : 783.99, now + 0.12)
      gain.gain.setValueAtTime(0.08, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.36)
    } catch {}
  }, [])

  const showToast = useCallback((type, message) => {
    setToast({ type, message })
    if (type === 'warning') playAlertSound('warning')
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 4000)
  }, [playAlertSound])

  const dark = prefs.dark
  const view = prefs.view
  const tagColors = prefs.tagColors || {}

  // --- task mutations -----------------------------------------------------
  const addTask = useCallback((draft) => {
    setTasks((prev) => [
      { id: uid(), createdAt: Date.now(), status: 'todo', ...draft },
      ...prev,
    ])
  }, [setTasks])

  const updateTask = useCallback((id, patch) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  }, [setTasks])

  const deleteTask = useCallback((id) => {
    const target = tasks.find((t) => t.id === id)
    setConfirmState({
      title: 'Delete task?',
      description: target
        ? `This will permanently delete "${target.title}". This action cannot be undone.`
        : 'This action cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        setTasks((prev) => prev.filter((t) => t.id !== id))
        showToast('success', 'Task deleted.')
      },
    })
  }, [tasks, setTasks, showToast])

  // Move a task for the board: change status and insert before `beforeId`
  // (or to the end of the column when null).
  const moveTask = useCallback((dragId, targetStatus, beforeId) => {
    setTasks((prev) => {
      const moving = prev.find((t) => t.id === dragId)
      if (!moving) return prev
      const without = prev.filter((t) => t.id !== dragId)
      const updated = { ...moving, status: targetStatus }
      if (!beforeId) {
        // Append after the last task of the target column.
        let lastIdx = -1
        without.forEach((t, i) => {
          if (t.status === targetStatus) lastIdx = i
        })
        without.splice(lastIdx + 1, 0, updated)
        return without
      }
      const idx = without.findIndex((t) => t.id === beforeId)
      if (idx === -1) without.push(updated)
      else without.splice(idx, 0, updated)
      return without
    })
  }, [setTasks])

  // --- prefs helpers ------------------------------------------------------
  const setPref = (patch) => setPrefs((p) => ({ ...p, ...patch }))
  const setTagColor = (tag, color) =>
    setPrefs((p) => ({ ...p, tagColors: { ...p.tagColors, [tag]: color } }))

  const colorForTag = useCallback(
    (tag) => tagColors[tag] || TAG_PALETTE[hashIndex(tag, TAG_PALETTE.length)],
    [tagColors]
  )

  // --- derived: all tags --------------------------------------------------
  const allTags = useMemo(() => {
    const s = new Set()
    tasks.forEach((t) => (t.tags || []).forEach((tg) => s.add(tg)))
    return [...s].sort()
  }, [tasks])

  const categories = useMemo(() => {
    const s = new Set()
    tasks.forEach((t) => t.category && s.add(t.category))
    return [...s].sort()
  }, [tasks])

  // --- filtering ----------------------------------------------------------
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tasks.filter((t) => {
      // status pill
      if (statusFilter === 'today') {
        if (!t.dueDate || t.dueDate !== todayStr()) return false
      } else if (statusFilter === 'upcoming') {
        if (!t.dueDate || t.dueDate <= todayStr()) return false
        if (t.status === 'completed') return false
      } else if (statusFilter === 'inprogress') {
        if (t.status !== 'inprogress') return false
      } else if (statusFilter === 'completed') {
        if (t.status !== 'completed') return false
      }
      if (categoryFilter && t.category !== categoryFilter) return false
      if (tagFilter && !(t.tags || []).includes(tagFilter)) return false
      if (dateFilter && t.dueDate !== dateFilter) return false
      if (q) {
        const hay = [
          t.title,
          t.category,
          t.addressTo,
          t.outcome,
          t.notes,
          t.risk,
          ...(t.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [tasks, statusFilter, categoryFilter, tagFilter, dateFilter, search])

  // --- completion stats ---------------------------------------------------
  const stats = useMemo(() => {
    const total = tasks.length
    const done = tasks.filter((t) => t.status === 'completed').length
    const byCat = {}
    tasks.forEach((t) => {
      const c = t.category || 'Uncategorized'
      byCat[c] = byCat[c] || { total: 0, done: 0 }
      byCat[c].total++
      if (t.status === 'completed') byCat[c].done++
    })
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0, byCat }
  }, [tasks])

  // --- notifications ------------------------------------------------------
  useEffect(() => {
    if (!prefs.notify) return
    if (typeof Notification === 'undefined') return
    const tick = () => {
      if (Notification.permission !== 'granted') return
      const now = Date.now()
      tasks.forEach((t) => {
        if (t.status === 'completed') return
        const dt = dueDateTime(t)
        if (!dt) return
        if (dt.getTime() <= now && !notifiedRef.current.has(t.id)) {
          notifiedRef.current.add(t.id)
          playAlertSound('warning')
          try {
            new Notification('Task due: ' + t.title, {
              body: t.category ? `Category: ${t.category}` : 'Due now',
            })
          } catch {}
        }
      })
    }
    tick()
    const h = setInterval(tick, 30000)
    return () => clearInterval(h)
  }, [prefs.notify, tasks])

  async function toggleNotify() {
    if (!prefs.notify) {
      if (typeof Notification === 'undefined') {
        showToast('warning', 'Browser notifications are not supported in this browser.')
        return
      }
      let perm = Notification.permission
      if (perm === 'default') {
        perm = await Notification.requestPermission()
      }
      if (perm !== 'granted') {
        showToast('warning', 'Notifications are blocked. Please allow them in your browser settings.')
        return
      }
      setPref({ notify: true })
      showToast('success', 'Notifications enabled.')
    } else {
      setPref({ notify: false })
      showToast('info', 'Notifications muted.')
    }
  }

  // --- deadline alerts (approaching & overdue) ----------------------------
  const deadlineAlerts = useMemo(() => {
    const now = Date.now()
    const today = todayStr()
    const overdue = []
    const approaching = []
    tasks.forEach((t) => {
      if (t.status === 'completed' || !t.dueDate) return
      const dt = new Date(`${t.dueDate}T${t.dueTime || '23:59'}:00`)
      const diffMs = dt.getTime() - now
      if (diffMs < 0) {
        overdue.push(t)
      } else if (t.dueDate === today || diffMs <= 24 * 60 * 60 * 1000) {
        approaching.push(t)
      }
    })
    return { overdue, approaching }
  }, [tasks])

  // --- active filter bar --------------------------------------------------
  const hasActiveFilter = categoryFilter || tagFilter || dateFilter || search

  async function exportToExcel() {
    if (filtered.length === 0) {
      showToast('warning', 'No tasks to export. Add a task or clear your filters first.')
      return
    }
    const wb = new ExcelJS.Workbook()
    wb.creator = 'AMC Daily Task Tracker'
    wb.created = new Date()

    const ws = wb.addWorksheet('Tasks', {
      views: [{ state: 'frozen', ySplit: 4 }],
    })

    // Title banner
    ws.mergeCells('A1:K1')
    const titleCell = ws.getCell('A1')
    titleCell.value = `AMC Daily Task Tracker — Exported ${todayStr()}`
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } }
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E22AA' } }
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
    ws.getRow(1).height = 30

    // Summary row
    const todoCount = filtered.filter((t) => t.status === 'todo').length
    const progCount = filtered.filter((t) => t.status === 'inprogress').length
    const doneCount = filtered.filter((t) => t.status === 'completed').length
    ws.mergeCells('A2:K2')
    const sumCell = ws.getCell('A2')
    sumCell.value = `Total: ${filtered.length}   |   To Do: ${todoCount}   |   In Progress: ${progCount}   |   Completed: ${doneCount}`
    sumCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } }
    sumCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
    sumCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
    ws.getRow(2).height = 20

    ws.getRow(3).height = 8

    // Header row
    const headers = ['#', 'Title', 'Status', 'Priority', 'Category', 'Whom to Address', 'Expected Outcome', 'Due Date', 'Due Time', 'Tags', 'Notes / Risk']
    const headerRow = ws.getRow(4)
    headerRow.values = headers
    headerRow.height = 24
    headerRow.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E22AA' } }
      cell.alignment = { vertical: 'middle', horizontal: 'left' }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      }
    })

    const statusLabel = { todo: 'To Do', inprogress: 'In Progress', completed: 'Completed' }
    const statusColor = {
      todo: 'FF475569',
      inprogress: 'FFD97706',
      completed: 'FF059669',
    }
    const prioColor = {
      high: 'FFDC2626',
      medium: 'FFD97706',
      low: 'FF2563EB',
    }

    filtered.forEach((t, idx) => {
      const row = ws.addRow([
        idx + 1,
        t.title || '',
        statusLabel[t.status] || t.status || 'To Do',
        (t.priority || 'medium').toUpperCase(),
        t.category || '—',
        t.addressTo || '—',
        t.outcome || '—',
        t.dueDate || '—',
        t.dueTime || '—',
        (t.tags || []).join(', ') || '—',
        [t.notes, t.risk].filter(Boolean).join(' | ') || '—',
      ])
      row.height = 20
      const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC'
      row.eachCell((cell, colNumber) => {
        cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
        cell.alignment = { vertical: 'middle', horizontal: colNumber === 1 ? 'center' : 'left', wrapText: true }
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        }
        if (colNumber === 3) {
          cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: statusColor[t.status] || 'FF475569' } }
        }
        if (colNumber === 4) {
          cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: prioColor[t.priority] || 'FF475569' } }
        }
      })
    })

    ws.columns = [
      { width: 6 },
      { width: 32 },
      { width: 14 },
      { width: 12 },
      { width: 16 },
      { width: 22 },
      { width: 24 },
      { width: 14 },
      { width: 12 },
      { width: 20 },
      { width: 32 },
    ]
    ws.autoFilter = { from: 'A4', to: 'K4' }

    const buf = await wb.xlsx.writeBuffer()
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `AMC-Tasks-${todayStr()}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!loaded) {
    return (
      <div
        style={{
          ...themeVars(dark),
          minHeight: '100vh',
          background: 'var(--bg2)',
          color: 'var(--text)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        Loading your tasks…
      </div>
    )
  }

  return (
    <div
      className="ptm-root"
      style={{
        ...themeVars(dark),
        minHeight: '100vh',
        background: 'var(--bg2)',
        color: 'var(--text)',
        transition: 'background 0.3s, color 0.3s',
      }}
    >
      <StyleBlock />

      <style>{`
        @media (max-width: 640px) {
          .ptm-nav-email { display: none !important; }
          .ptm-nav-subtitle { display: none !important; }
          .ptm-signout-text { display: none !important; }
          .ptm-toolbar-spacer { display: none !important; }
        }
      `}</style>
      {/* Responsive AMC campus background image + soft gradient overlay */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 0,
          backgroundImage: `url('/amc-campus-bg.webp'), url('/amc-campus-bg.jpg')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center bottom',
          backgroundRepeat: 'no-repeat',
          opacity: dark ? 0.14 : 0.28,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 0,
          background: dark
            ? 'linear-gradient(180deg, rgba(11,11,18,0.94) 0%, rgba(11,11,18,0.82) 55%, rgba(11,11,18,0.90) 100%)'
            : 'linear-gradient(180deg, rgba(246,248,252,0.92) 0%, rgba(246,248,252,0.72) 50%, rgba(246,248,252,0.85) 100%)',
        }}
      />

      {/* Unified Top Navigation Bar with AMC Logo */}
      <nav
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          background: dark ? 'rgba(11,11,18,0.82)' : 'rgba(255,255,255,0.84)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            maxWidth: 1360,
            margin: '0 auto',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'nowrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img
              src="/amc-institutions-logo.jpg"
              onError={(e) => {
                e.currentTarget.onerror = null
                e.currentTarget.src = '/AMC Logo.jpg'
              }}
              alt="AMC Institutions Logo"
              style={{
                height: 34,
                width: 'auto',
                maxWidth: 120,
                objectFit: 'contain',
                borderRadius: 6,
                flexShrink: 0,
              }}
            />
            <div className="ptm-nav-subtitle" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: 'var(--border2)', fontSize: 14 }}>|</span>
              <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
                Daily Task Tracker
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {userEmail && (
              <span
                className="ptm-nav-email"
                style={{
                  fontSize: 12.5,
                  color: 'var(--muted)',
                  marginRight: 4,
                  maxWidth: 200,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={userEmail}
              >
                {userEmail}
              </span>
            )}
            <IconToggle
              on={prefs.notify}
              onClick={toggleNotify}
              title="Browser notifications when a task is due"
              onIcon={<Bell size={16} />}
              offIcon={<BellOff size={16} />}
            />
            <IconToggle
              on={dark}
              onClick={() => setPref({ dark: !dark })}
              title="Toggle theme"
              onIcon={<Moon size={16} />}
              offIcon={<Sun size={16} />}
            />
            {onSignOut && (
              <button
                onClick={() =>
                  setConfirmState({
                    title: 'Sign out?',
                    description: 'Are you sure you want to sign out of AMC Daily Task Tracker?',
                    confirmLabel: 'Sign out',
                    destructive: false,
                    onConfirm: onSignOut,
                  })
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 9,
                  border: '1px solid var(--border2)',
                  background: 'var(--panel)',
                  color: 'var(--text)',
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                <LogOut size={14} /> <span className="ptm-signout-text">Sign out</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      <div style={{ position: 'relative', zIndex: 1, maxWidth: 1360, margin: '0 auto', padding: '24px 20px 80px' }}>
        {/* Header */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <ProgressRing pct={stats.pct} />
            <div>
              <h1 style={{ margin: 0, fontSize: 26, letterSpacing: -0.6 }}>
                My <span style={{ color: dark ? '#818cf8' : '#1e22aa' }}>Tasks</span>
              </h1>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {stats.done} of {stats.total} done · {stats.pct}% complete
              </div>
            </div>
          </div>
        </header>

        {/* Per-category progress */}
        {Object.keys(stats.byCat).length > 0 && (
          <CategoryBars byCat={stats.byCat} onPick={setCategoryFilter} />
        )}

        {/* Deadline Alerts Banner (Overdue & Approaching) */}
        {(deadlineAlerts.overdue.length > 0 || deadlineAlerts.approaching.length > 0) && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              marginBottom: 16,
            }}
          >
            {deadlineAlerts.overdue.length > 0 && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(239,68,68,0.30)',
                  background: dark ? 'rgba(239,68,68,0.12)' : 'rgba(254,242,242,0.92)',
                  color: dark ? '#fca5a5' : '#991b1b',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>{deadlineAlerts.overdue.length} deadline passed:</strong>{' '}
                    {deadlineAlerts.overdue.slice(0, 3).map((t) => t.title).join(', ')}
                    {deadlineAlerts.overdue.length > 3 ? ` +${deadlineAlerts.overdue.length - 3} more` : ''}
                  </span>
                </div>
              </div>
            )}
            {deadlineAlerts.approaching.length > 0 && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(245,158,11,0.35)',
                  background: dark ? 'rgba(245,158,11,0.12)' : 'rgba(255,251,235,0.92)',
                  color: dark ? '#fcd34d' : '#92400e',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={16} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>{deadlineAlerts.approaching.length} approaching deadline:</strong>{' '}
                    {deadlineAlerts.approaching.slice(0, 3).map((t) => t.title).join(', ')}
                    {deadlineAlerts.approaching.length > 3 ? ` +${deadlineAlerts.approaching.length - 3} more` : ''}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Add box */}
        <AddBox
          onAdd={(t) => {
            addTask(t)
            showToast('success', 'Task added.')
          }}
          onError={(msg) => showToast('warning', msg)}
          allTags={allTags}
          categories={categories}
          colorForTag={colorForTag}
          setTagColor={setTagColor}
          dark={dark}
        />

        {/* Filter pills + search + view switch */}
        <div
          style={{
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            flexWrap: 'wrap',
            margin: '18px 0 12px',
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              ['all', 'All'],
              ['today', 'Today'],
              ['upcoming', 'Upcoming'],
              ['inprogress', 'In Progress'],
              ['completed', 'Completed'],
            ].map(([k, label]) => (
              <button
                key={k}
                className="ptm-pill"
                data-active={statusFilter === k}
                onClick={() => setStatusFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ptm-toolbar-spacer" style={{ flex: 1 }} />

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <DatePicker
              date={dateFilter}
              time=""
              onChange={(d) => setDateFilter(d)}
            />
          </div>

          <div className="ptm-search">
            <Search size={15} style={{ color: 'var(--muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
            />
            {search && (
              <button className="ptm-iconbtn" onClick={() => setSearch('')}>
                <X size={14} />
              </button>
            )}
          </div>

          <ViewSwitch view={view} onChange={(v) => setPref({ view: v })} />

          <button
            onClick={exportToExcel}
            title="Export filtered tasks to styled Excel (.xlsx)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 36,
              padding: '0 12px',
              borderRadius: 10,
              border: '1px solid rgba(30,34,170,0.22)',
              background: dark ? 'rgba(129,140,248,0.16)' : '#1e22aa',
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(30,34,170,0.18)',
            }}
          >
            <Download size={14} /> Export Excel
          </button>
        </div>

        {/* Active filter bar */}
        {hasActiveFilter && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            <span style={{ color: 'var(--muted)' }}>Filters:</span>
            {dateFilter && (
              <span className="ptm-chip">
                Date: {dateFilter}
                <button
                  className="ptm-iconbtn"
                  onClick={() => setDateFilter('')}
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {categoryFilter && (
              <FilterChip label={`Category: ${categoryFilter}`} onClear={() => setCategoryFilter(null)} />
            )}
            {tagFilter && (
              <FilterChip
                label={`#${tagFilter}`}
                color={colorForTag(tagFilter)}
                onClear={() => setTagFilter(null)}
              />
            )}
            {search && <FilterChip label={`"${search}"`} onClear={() => setSearch('')} />}
            <button
              className="ptm-textbtn"
              onClick={() => {
                setCategoryFilter(null)
                setTagFilter(null)
                setSearch('')
              }}
            >
              Clear all
            </button>
          </div>
        )}

        {/* Views */}
        {filtered.length === 0 ? (
          <EmptyState />
        ) : view === 'list' ? (
          <ListView
            tasks={filtered}
            allTasksLen={tasks.length}
            colorForTag={colorForTag}
            setTagColor={setTagColor}
            allTags={allTags}
            categories={categories}
            onUpdate={updateTask}
            onDelete={deleteTask}
            onPickCategory={setCategoryFilter}
            onPickTag={setTagFilter}
          />
        ) : view === 'board' ? (
          <BoardView
            tasks={filtered}
            colorForTag={colorForTag}
            onMove={moveTask}
            onEdit={setEditing}
            onPickCategory={setCategoryFilter}
            onPickTag={setTagFilter}
          />
        ) : (
          <TableView
            tasks={filtered}
            colorForTag={colorForTag}
            onUpdate={updateTask}
            onEdit={setEditing}
            onPickCategory={setCategoryFilter}
            onPickTag={setTagFilter}
          />
        )}
      </div>

      {/* Edit modal (board / table) */}
      {editing && (
        <Modal onClose={() => setEditing(null)}>
          <TaskForm
            initial={editing}
            mode="edit"
            allTags={allTags}
            categories={categories}
            colorForTag={colorForTag}
            setTagColor={setTagColor}
            onCancel={() => setEditing(null)}
            onSubmit={(patch) => {
              updateTask(editing.id, patch)
              setEditing(null)
              showToast('success', 'Task updated.')
            }}
            onDelete={() => {
              deleteTask(editing.id)
              setEditing(null)
            }}
          />
        </Modal>
      )}

      {/* shadcn/ui-style Confirmation AlertDialog */}
      {confirmState && (
        <Modal onClose={() => setConfirmState(null)}>
          <div style={{ padding: 4, maxWidth: 400 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>
              {confirmState.title}
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.5 }}>
              {confirmState.description}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                onClick={() => setConfirmState(null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--border2)',
                  background: 'var(--panel)',
                  color: 'var(--text)',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const fn = confirmState.onConfirm
                  setConfirmState(null)
                  fn?.()
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: confirmState.destructive ? '#dc2626' : '#1e22aa',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {confirmState.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* shadcn/ui-style Toast Notification */}
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderRadius: 10,
            border: '1px solid var(--border2)',
            background: 'var(--pop)',
            color: 'var(--text)',
            boxShadow: '0 12px 32px rgba(15,23,42,0.18)',
            fontSize: 13.5,
            fontWeight: 500,
            maxWidth: 360,
          }}
        >
          {toast.type === 'warning' && <AlertTriangle size={16} style={{ color: '#d97706', flexShrink: 0 }} />}
          {toast.type === 'success' && <Check size={16} style={{ color: '#059669', flexShrink: 0 }} />}
          <span>{toast.message}</span>
          <button
            className="ptm-iconbtn"
            onClick={() => setToast(null)}
            style={{ marginLeft: 4 }}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

// ===========================================================================
// Header bits
// ===========================================================================
function ProgressRing({ pct }) {
  const r = 20
  const c = 2 * Math.PI * r
  const off = c - (pct / 100) * c
  return (
    <svg width="52" height="52" viewBox="0 0 52 52">
      <defs>
        <linearGradient id="ptm-ring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <circle cx="26" cy="26" r={r} fill="none" stroke="var(--border)" strokeWidth="5" />
      <circle
        cx="26"
        cy="26"
        r={r}
        fill="none"
        stroke="url(#ptm-ring)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={off}
        transform="rotate(-90 26 26)"
        style={{ transition: 'stroke-dashoffset 0.5s ease' }}
      />
      <text
        x="26"
        y="30"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="var(--text)"
      >
        {pct}%
      </text>
    </svg>
  )
}

function IconToggle({ on, onClick, title, onIcon, offIcon }) {
  return (
    <button
      className="ptm-iconbtn ptm-toggle"
      data-on={on}
      onClick={onClick}
      title={title}
      style={{ width: 38, height: 38 }}
    >
      {on ? onIcon : offIcon}
    </button>
  )
}

function CategoryBars({ byCat, onPick }) {
  const entries = Object.entries(byCat).sort((a, b) => b[1].total - a[1].total)
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
        gap: 10,
        marginBottom: 18,
      }}
    >
      {entries.map(([cat, { total, done }]) => {
        const pct = total ? Math.round((done / total) * 100) : 0
        return (
          <button
            key={cat}
            className="ptm-catbar"
            onClick={() => onPick(cat === 'Uncategorized' ? null : cat)}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              <span style={{ fontWeight: 600 }}>{cat}</span>
              <span style={{ color: 'var(--muted)' }}>
                {done}/{total}
              </span>
            </div>
            <div className="ptm-track">
              <div className="ptm-fill" style={{ width: `${pct}%` }} />
            </div>
          </button>
        )
      })}
    </div>
  )
}

function ViewSwitch({ view, onChange }) {
  const opts = [
    ['list', <ListIcon size={15} key="l" />, 'List'],
    ['board', <Columns size={15} key="b" />, 'Board'],
    ['table', <TableIcon size={15} key="t" />, 'Table'],
  ]
  return (
    <div className="ptm-segment">
      {opts.map(([k, icon, label]) => (
        <button
          key={k}
          data-active={view === k}
          onClick={() => onChange(k)}
          title={label}
        >
          {icon}
          <span className="ptm-seg-label">{label}</span>
        </button>
      ))}
    </div>
  )
}

function FilterChip({ label, color, onClear }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 8px',
        borderRadius: 999,
        background: 'var(--chip)',
        border: '1px solid var(--border)',
      }}
    >
      {color && (
        <span
          style={{ width: 8, height: 8, borderRadius: 999, background: color }}
        />
      )}
      {label}
      <button className="ptm-iconbtn" onClick={onClear} style={{ width: 18, height: 18 }}>
        <X size={12} />
      </button>
    </span>
  )
}

function EmptyState() {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '60px 20px',
        color: 'var(--muted)',
      }}
    >
      <div style={{ fontSize: 40, marginBottom: 8 }}>🗒️</div>
      <div>No tasks here. Add one above to get started.</div>
    </div>
  )
}

// ===========================================================================
// Add box (always-visible title + Add; details expand on hover/focus)
// ===========================================================================
function validateTaskFields(d) {
  const errors = {}
  if (!d.title || !d.title.trim()) errors.title = 'Title is required'
  if (!d.category || !d.category.trim()) errors.category = 'Category is required'
  if (!d.dueDate) errors.dueDate = 'Due date is required'
  const keys = Object.keys(errors)
  return {
    ok: keys.length === 0,
    errors,
    message: keys.length ? `Please fill required fields: ${Object.values(errors).join(', ')}.` : '',
  }
}

function AddBox({ onAdd, onError, allTags, categories, colorForTag, setTagColor }) {
  const empty = {
    title: '',
    category: '',
    priority: 'medium',
    status: 'todo',
    dueDate: '',
    dueTime: '',
    addressTo: '',
    outcome: '',
    tags: [],
    notes: '',
    risk: '',
  }
  const [draft, setDraft] = useState(empty)
  const [errors, setErrors] = useState({})
  const titleRef = useRef(null)

  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }))
    setErrors((e) => {
      const next = { ...e }
      Object.keys(patch).forEach((k) => delete next[k])
      return next
    })
  }

  function commit() {
    const check = validateTaskFields(draft)
    if (!check.ok) {
      setErrors(check.errors)
      onError?.(check.message)
      if (check.errors.title) titleRef.current?.focus()
      return
    }
    onAdd({ ...draft, title: draft.title.trim(), category: draft.category.trim(), addressTo: draft.addressTo.trim() })
    setDraft(empty)
    setErrors({})
    // Refocus title for rapid add; box stays expanded because focus stays in.
    requestAnimationFrame(() => titleRef.current?.focus())
  }

  const hasErrors = Object.keys(errors).length > 0

  return (
    <div className="ptm-addbox" data-has-errors={hasErrors || undefined}>
      <div className="ptm-addrow">
        <input
          ref={titleRef}
          className="ptm-addtitle"
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
          placeholder="Add a task title * (required)…"
          style={errors.title ? { boxShadow: 'inset 0 0 0 1.5px #dc2626', borderRadius: 8 } : undefined}
        />
        <button className="ptm-addbtn" onClick={commit}>
          <Plus size={16} /> Add
        </button>
      </div>

      <div className="ptm-details">
        <div className="ptm-details-inner">
          <Field label="Category" required>
            <input
              className="ptm-input"
              list="ptm-cats"
              value={draft.category}
              onChange={(e) => set({ category: e.target.value })}
              placeholder="e.g. Work, Academics"
              style={errors.category ? { borderColor: '#dc2626' } : undefined}
            />
            <datalist id="ptm-cats">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>

          <Field label="Priority" required>
            <PrioritySelect
              value={draft.priority}
              onChange={(p) => set({ priority: p })}
            />
          </Field>

          <Field label="Status" required>
            <select
              className="ptm-input"
              value={draft.status}
              onChange={(e) => set({ status: e.target.value })}
            >
              <option value="todo">To Do</option>
              <option value="inprogress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </Field>

          <Field label="Due Date" required>
            <div style={errors.dueDate ? { border: '1px solid #dc2626', borderRadius: 10 } : undefined}>
              <DatePicker
                date={draft.dueDate}
                time={draft.dueTime}
                onChange={(date, time) => set({ dueDate: date, dueTime: time })}
              />
            </div>
          </Field>

          <Field label="Due Time">
            <TimePicker12h
              value={draft.dueTime}
              onChange={(t) => set({ dueTime: t })}
            />
          </Field>

          <Field label="Whom to Address">
            <input
              className="ptm-input"
              value={draft.addressTo}
              onChange={(e) => set({ addressTo: e.target.value })}
              placeholder="e.g. HOD, Principal, Team Lead"
            />
          </Field>

          <Field label="Expected Outcome">
            <input
              className="ptm-input"
              value={draft.outcome}
              onChange={(e) => set({ outcome: e.target.value })}
              placeholder="e.g. Signed approval / Report"
            />
          </Field>

          <Field label="Notes" wide>
            <input
              className="ptm-input"
              value={draft.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder="Optional description or action notes…"
            />
          </Field>

          <Field label="Tags" wide>
            <TagInput
              value={draft.tags}
              onChange={(tags) => set({ tags })}
              allTags={allTags}
              colorForTag={colorForTag}
              setTagColor={setTagColor}
            />
          </Field>

          <Field label="Risk if not completed" wide>
            <input
              className="ptm-input"
              value={draft.risk}
              onChange={(e) => set({ risk: e.target.value })}
              placeholder="What happens if this slips?"
            />
          </Field>
        </div>
      </div>
    </div>
  )
}

function Field({ label, required, children, wide }) {
  return (
    <div style={{ gridColumn: wide ? '1 / -1' : 'auto' }}>
      <label
        style={{
          display: 'block',
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
          color: 'var(--muted)',
          marginBottom: 5,
        }}
      >
        {label}
        {required && <span style={{ color: '#dc2626', marginLeft: 3, fontWeight: 700 }}>*</span>}
      </label>
      {children}
    </div>
  )
}

function PrioritySelect({ value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => onChange(p)}
          className="ptm-prio"
          data-active={value === p}
          style={{ '--pc': PRIORITY_COLOR[p] }}
        >
          <span className="ptm-dot" style={{ background: PRIORITY_COLOR[p] }} />
          {p}
        </button>
      ))}
    </div>
  )
}

// ===========================================================================
// Custom date + time picker
// ===========================================================================
function TimePicker12h({ value, onChange }) {
  const [h24, mStr] = (value || '').split(':')
  const hasVal = Boolean(value && h24 !== undefined)
  const hNum = hasVal ? parseInt(h24, 10) : 9
  const ampm = hasVal ? (hNum >= 12 ? 'PM' : 'AM') : 'AM'
  const h12 = hasVal ? String(hNum % 12 || 12) : ''
  const min = hasVal ? (mStr || '00') : ''

  const emit = (nextH12, nextMin, nextAmPm) => {
    const h = parseInt(nextH12 || '9', 10)
    const m = nextMin || '00'
    let hOut = h % 12
    if (nextAmPm === 'PM') hOut += 12
    onChange(`${pad(hOut)}:${m}`)
  }

  return (
    <div
      className="ptm-input"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '4px 8px',
        height: 36,
      }}
    >
      <Clock size={13} style={{ color: 'var(--muted)', flexShrink: 0 }} />
      <select
        aria-label="Hour"
        value={h12}
        onChange={(e) => emit(e.target.value, min, ampm)}
        style={{
          border: 'none',
          background: 'transparent',
          color: h12 ? 'var(--text)' : 'var(--muted)',
          fontSize: 12.5,
          outline: 'none',
          cursor: 'pointer',
        }}
      >
        <option value="" disabled>
          Hr
        </option>
        {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span style={{ color: 'var(--muted)', fontSize: 12 }}>:</span>
      <select
        aria-label="Minute"
        value={min}
        onChange={(e) => emit(h12 || '9', e.target.value, ampm)}
        style={{
          border: 'none',
          background: 'transparent',
          color: min ? 'var(--text)' : 'var(--muted)',
          fontSize: 12.5,
          outline: 'none',
          cursor: 'pointer',
        }}
      >
        <option value="" disabled>
          Min
        </option>
        {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      <select
        aria-label="AM or PM"
        value={ampm}
        onChange={(e) => emit(h12 || '9', min, e.target.value)}
        style={{
          border: 'none',
          background: 'transparent',
          color: 'var(--text)',
          fontSize: 12,
          fontWeight: 600,
          outline: 'none',
          cursor: 'pointer',
          marginLeft: 'auto',
        }}
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
      {hasVal && (
        <button
          type="button"
          className="ptm-iconbtn"
          onClick={() => onChange('')}
          title="Clear time"
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}

function DatePicker({ date, time, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const [view, setView] = useState(() => {
    if (date) {
      const [y, m] = date.split('-').map(Number)
      return { y, m: m - 1 }
    }
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })

  useEffect(() => {
    if (!open) return
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  const first = new Date(view.y, view.m, 1)
  const startDow = first.getDay()
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate()
  const cells = []
  for (let i = 0; i < startDow; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const selected = date
  const today = todayStr()
  const [hh, mm] = (time || '').split(':')

  const pick = (d) => {
    const ds = `${view.y}-${pad(view.m + 1)}-${pad(d)}`
    onChange(ds, time || '')
  }
  const setTime = (h, m) => {
    onChange(date || today, `${pad(h)}:${pad(m)}`)
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        className="ptm-input ptm-datebtn"
        onClick={() => setOpen((o) => !o)}
      >
        <CalIcon size={14} style={{ color: 'var(--muted)' }} />
        <span style={{ color: date ? 'var(--text)' : 'var(--muted)' }}>
          {date ? formatDue({ dueDate: date, dueTime: time }) : 'Pick a date'}
        </span>
        {date && (
          <X
            size={13}
            className="ptm-clear"
            onClick={(e) => {
              e.stopPropagation()
              onChange('', '')
            }}
          />
        )}
      </button>

      {open && (
        <div className="ptm-cal">
          <div className="ptm-cal-head">
            <button
              type="button"
              className="ptm-iconbtn"
              onClick={() => setView((v) => shiftMonth(v, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <strong>
              {first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </strong>
            <button
              type="button"
              className="ptm-iconbtn"
              onClick={() => setView((v) => shiftMonth(v, 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="ptm-cal-grid ptm-cal-dow">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
              <div key={i}>{d}</div>
            ))}
          </div>
          <div className="ptm-cal-grid">
            {cells.map((d, i) => {
              if (!d) return <div key={i} />
              const ds = `${view.y}-${pad(view.m + 1)}-${pad(d)}`
              return (
                <button
                  type="button"
                  key={i}
                  className="ptm-day"
                  data-selected={selected === ds}
                  data-today={today === ds}
                  onClick={() => pick(d)}
                >
                  {d}
                </button>
              )
            })}
          </div>

          <div className="ptm-cal-time">
            <Clock size={14} style={{ color: 'var(--muted)' }} />
            <select
              className="ptm-input ptm-timesel"
              value={hh || ''}
              onChange={(e) => setTime(Number(e.target.value), Number(mm || 0))}
            >
              <option value="">--</option>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={pad(h)}>
                  {pad(h)}
                </option>
              ))}
            </select>
            <span>:</span>
            <select
              className="ptm-input ptm-timesel"
              value={mm || ''}
              onChange={(e) => setTime(Number(hh || 0), Number(e.target.value))}
            >
              <option value="">--</option>
              {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                <option key={m} value={pad(m)}>
                  {pad(m)}
                </option>
              ))}
            </select>
            <div className="ptm-toolbar-spacer" style={{ flex: 1 }} />
            <button type="button" className="ptm-textbtn" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function shiftMonth(v, delta) {
  let m = v.m + delta
  let y = v.y
  if (m < 0) {
    m = 11
    y--
  } else if (m > 11) {
    m = 0
    y++
  }
  return { y, m }
}

// ===========================================================================
// Tag token input with search + create + recolor
// ===========================================================================
function TagInput({ value, onChange, allTags, colorForTag, setTagColor }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [swatchFor, setSwatchFor] = useState(null)
  const ref = useRef(null)

  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
        setSwatchFor(null)
      }
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const suggestions = allTags
    .filter((t) => !value.includes(t) && t.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 6)
  const canCreate =
    q.trim() &&
    !allTags.some((t) => t.toLowerCase() === q.trim().toLowerCase()) &&
    !value.some((t) => t.toLowerCase() === q.trim().toLowerCase())

  const add = (tag) => {
    const t = tag.trim()
    if (!t) return
    if (!value.includes(t)) onChange([...value, t])
    setQ('')
  }
  const remove = (tag) => onChange(value.filter((t) => t !== tag))

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div className="ptm-taginput" onClick={() => setOpen(true)}>
        {value.map((tag) => (
          <span
            key={tag}
            className="ptm-tagchip"
            style={{ '--tc': colorForTag(tag) }}
          >
            <button
              type="button"
              className="ptm-tagdot"
              title="Recolor"
              style={{ background: colorForTag(tag) }}
              onClick={(e) => {
                e.stopPropagation()
                setSwatchFor(swatchFor === tag ? null : tag)
              }}
            />
            {tag}
            <button type="button" className="ptm-tagx" onClick={() => remove(tag)}>
              <X size={11} />
            </button>
            {swatchFor === tag && (
              <SwatchPicker
                current={colorForTag(tag)}
                onPick={(c) => {
                  setTagColor(tag, c)
                  setSwatchFor(null)
                }}
              />
            )}
          </span>
        ))}
        <input
          className="ptm-taginput-field"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (suggestions.length) add(suggestions[0])
              else if (canCreate) add(q)
            } else if (e.key === 'Backspace' && !q && value.length) {
              remove(value[value.length - 1])
            }
          }}
          placeholder={value.length ? '' : 'Add tags…'}
        />
      </div>

      {open && (suggestions.length > 0 || canCreate) && (
        <div className="ptm-tagmenu">
          {suggestions.map((t) => (
            <button
              type="button"
              key={t}
              className="ptm-tagopt"
              onClick={() => add(t)}
            >
              <span
                className="ptm-dot"
                style={{ background: colorForTag(t) }}
              />
              {t}
            </button>
          ))}
          {canCreate && (
            <button type="button" className="ptm-tagopt" onClick={() => add(q)}>
              <Plus size={13} /> Create “{q.trim()}”
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function SwatchPicker({ current, onPick }) {
  return (
    <div className="ptm-swatches" onClick={(e) => e.stopPropagation()}>
      {TAG_PALETTE.map((c) => (
        <button
          type="button"
          key={c}
          className="ptm-swatch"
          data-active={c === current}
          style={{ background: c }}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  )
}

// ===========================================================================
// Reusable task form (inline edit + modal)
// ===========================================================================
function TaskForm({
  initial,
  mode,
  allTags,
  categories,
  colorForTag,
  setTagColor,
  onSubmit,
  onCancel,
  onDelete,
}) {
  const [d, setD] = useState({
    title: initial.title || '',
    category: initial.category || '',
    priority: initial.priority || 'medium',
    status: initial.status || 'todo',
    dueDate: initial.dueDate || '',
    dueTime: initial.dueTime || '',
    tags: initial.tags || [],
    addressTo: initial.addressTo || '',
    outcome: initial.outcome || '',
    notes: initial.notes || '',
    risk: initial.risk || '',
  })
  const [errors, setErrors] = useState({})
  const set = (patch) => {
    setD((x) => ({ ...x, ...patch }))
    setErrors((e) => {
      const next = { ...e }
      Object.keys(patch).forEach((k) => delete next[k])
      return next
    })
  }

  const submit = () => {
    const check = validateTaskFields(d)
    if (!check.ok) {
      setErrors(check.errors)
      return
    }
    onSubmit({ ...d, title: d.title.trim(), category: d.category.trim(), addressTo: d.addressTo.trim() })
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {mode === 'edit' && <h3 style={{ margin: 0 }}>Edit task</h3>}
      {Object.keys(errors).length > 0 && (
        <div style={{ fontSize: 12.5, color: '#dc2626', background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.25)', padding: '8px 10px', borderRadius: 8 }}>
          Please fill in all required fields marked with *.
        </div>
      )}
      <input
        className="ptm-input"
        value={d.title}
        onChange={(e) => set({ title: e.target.value })}
        placeholder="Title *"
        style={{ fontSize: 15, fontWeight: 600, ...(errors.title ? { borderColor: '#dc2626' } : {}) }}
      />
      <div className="ptm-edit-grid">
        <Field label="Category" required>
          <input
            className="ptm-input"
            list="ptm-cats-edit"
            value={d.category}
            onChange={(e) => set({ category: e.target.value })}
            style={errors.category ? { borderColor: '#dc2626' } : undefined}
          />
          <datalist id="ptm-cats-edit">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Status" required>
          <select
            className="ptm-input"
            value={d.status}
            onChange={(e) => set({ status: e.target.value })}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority" required>
          <PrioritySelect value={d.priority} onChange={(p) => set({ priority: p })} />
        </Field>
        <Field label="Due Date" required>
          <div style={errors.dueDate ? { border: '1px solid #dc2626', borderRadius: 10 } : undefined}>
            <DatePicker
              date={d.dueDate}
              time={d.dueTime}
              onChange={(date, time) => set({ dueDate: date, dueTime: time })}
            />
          </div>
        </Field>
        <Field label="Due Time">
          <TimePicker12h
            value={d.dueTime}
            onChange={(t) => set({ dueTime: t })}
          />
        </Field>
        <Field label="Whom to Address">
          <input
            className="ptm-input"
            value={d.addressTo}
            onChange={(e) => set({ addressTo: e.target.value })}
            placeholder="e.g. HOD, Principal, Team Lead"
          />
        </Field>
        <Field label="Expected Outcome">
          <input
            className="ptm-input"
            value={d.outcome}
            onChange={(e) => set({ outcome: e.target.value })}
            placeholder="e.g. Signed approval / Report"
          />
        </Field>
      </div>
      <Field label="Notes" wide>
        <input
          className="ptm-input"
          value={d.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="Optional description or action notes…"
        />
      </Field>
      <Field label="Tags" wide>
        <TagInput
          value={d.tags}
          onChange={(tags) => set({ tags })}
          allTags={allTags}
          colorForTag={colorForTag}
          setTagColor={setTagColor}
        />
      </Field>
      {/* Risk only meaningful once due; show field but hint */}
      <Field label="Risk if not completed" wide>
        <input
          className="ptm-input"
          value={d.risk}
          onChange={(e) => set({ risk: e.target.value })}
          placeholder="What happens if this slips?"
        />
      </Field>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        {onDelete && (
          <button className="ptm-btn ptm-danger" onClick={onDelete} style={{ marginRight: 'auto' }}>
            <Trash2 size={15} /> Delete
          </button>
        )}
        <button className="ptm-btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="ptm-btn ptm-primary" onClick={submit}>
          <Check size={15} /> Save
        </button>
      </div>
    </div>
  )
}

// ===========================================================================
// List view (cards sorted by due date, inline edit)
// ===========================================================================
function sortByDue(tasks) {
  return [...tasks].sort((a, b) => {
    const ad = a.dueDate ? dueDateTime(a).getTime() : Infinity
    const bd = b.dueDate ? dueDateTime(b).getTime() : Infinity
    if (ad !== bd) return ad - bd
    return (b.createdAt || 0) - (a.createdAt || 0)
  })
}

function ListView({
  tasks,
  colorForTag,
  setTagColor,
  allTags,
  categories,
  onUpdate,
  onDelete,
  onPickCategory,
  onPickTag,
}) {
  const sorted = sortByDue(tasks)
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {sorted.map((t) => (
        <TaskCard
          key={t.id}
          task={t}
          colorForTag={colorForTag}
          setTagColor={setTagColor}
          allTags={allTags}
          categories={categories}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onPickCategory={onPickCategory}
          onPickTag={onPickTag}
        />
      ))}
    </div>
  )
}

function TaskCard({
  task,
  colorForTag,
  setTagColor,
  allTags,
  categories,
  onUpdate,
  onDelete,
  onPickCategory,
  onPickTag,
}) {
  const [editing, setEditing] = useState(false)
  const overdue = isOverdue(task)
  const arrived = dueArrived(task)
  const done = task.status === 'completed'

  if (editing) {
    return (
      <div className="ptm-card" style={{ padding: 16 }}>
        <TaskForm
          initial={task}
          mode="edit"
          allTags={allTags}
          categories={categories}
          colorForTag={colorForTag}
          setTagColor={setTagColor}
          onCancel={() => setEditing(false)}
          onSubmit={(patch) => {
            onUpdate(task.id, patch)
            setEditing(false)
          }}
          onDelete={() => onDelete(task.id)}
        />
      </div>
    )
  }

  return (
    <div
      className="ptm-card"
      data-overdue={arrived && !done}
      style={{ padding: 16 }}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <button
          className="ptm-check"
          data-done={done}
          onClick={() =>
            onUpdate(task.id, { status: done ? 'todo' : 'completed' })
          }
          title={done ? 'Mark as to-do' : 'Mark complete'}
        >
          {done && <Check size={14} />}
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                fontWeight: 600,
                fontSize: 15,
                textDecoration: done ? 'line-through' : 'none',
                opacity: done ? 0.55 : 1,
              }}
            >
              {task.title}
            </span>
            <span
              className="ptm-dot"
              style={{ background: PRIORITY_COLOR[task.priority] }}
              title={`${task.priority} priority`}
            />
            <StatusBadge status={task.status} />
          </div>

          <div
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginTop: 8,
              fontSize: 12.5,
            }}
          >
            {task.category && (
              <button className="ptm-meta" onClick={() => onPickCategory(task.category)}>
                {task.category}
              </button>
            )}
            {task.dueDate && (
              <span
                className="ptm-meta"
                data-red={arrived && !done}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <CalIcon size={12} />
                {formatDue(task)}
                {overdue && ' · overdue'}
              </span>
            )}
            {(task.tags || []).map((tg) => (
              <button
                key={tg}
                className="ptm-tagchip ptm-tagchip-sm"
                style={{ '--tc': colorForTag(tg) }}
                onClick={() => onPickTag(tg)}
              >
                <span className="ptm-tagdot" style={{ background: colorForTag(tg) }} />
                {tg}
              </button>
            ))}
          </div>

          {arrived && !done && task.risk && (
            <div className="ptm-risk">
              <AlertTriangle size={13} />
              {task.risk}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <button className="ptm-iconbtn" onClick={() => setEditing(true)} title="Edit">
            <Pencil size={15} />
          </button>
          <button
            className="ptm-iconbtn"
            onClick={() => onDelete(task.id)}
            title="Delete"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}

function StatusBadge({ status }) {
  const bg = {
    todo: 'var(--chip)',
    inprogress: 'rgba(99,102,241,0.18)',
    completed: 'rgba(34,197,94,0.18)',
  }[status]
  return (
    <span
      style={{
        fontSize: 11,
        padding: '2px 8px',
        borderRadius: 999,
        background: bg,
        color: 'var(--text)',
        opacity: 0.85,
      }}
    >
      {STATUS_LABEL[status]}
    </span>
  )
}

// ===========================================================================
// Board view (Kanban with drag/drop)
// ===========================================================================
function BoardView({ tasks, colorForTag, onMove, onEdit, onPickCategory, onPickTag }) {
  const [dragId, setDragId] = useState(null)
  const [overCol, setOverCol] = useState(null)

  return (
    <div className="ptm-board">
      {STATUSES.map((status) => {
        const col = tasks.filter((t) => t.status === status)
        return (
          <div
            key={status}
            className="ptm-col"
            data-over={overCol === status}
            onDragOver={(e) => {
              e.preventDefault()
              setOverCol(status)
            }}
            onDragLeave={() => setOverCol((c) => (c === status ? null : c))}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId) onMove(dragId, status, null)
              setDragId(null)
              setOverCol(null)
            }}
          >
            <div className="ptm-col-head">
              <span>{STATUS_LABEL[status]}</span>
              <span className="ptm-count">{col.length}</span>
            </div>
            <div style={{ display: 'grid', gap: 10, minHeight: 20 }}>
              {col.map((t) => {
                const overdue = isOverdue(t)
                const arrived = dueArrived(t)
                const done = t.status === 'completed'
                return (
                  <div
                    key={t.id}
                    className="ptm-bcard"
                    draggable
                    data-overdue={arrived && !done}
                    onDragStart={() => setDragId(t.id)}
                    onDragEnd={() => {
                      setDragId(null)
                      setOverCol(null)
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (dragId && dragId !== t.id) onMove(dragId, status, t.id)
                      setDragId(null)
                      setOverCol(null)
                    }}
                    onClick={() => onEdit(t)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <GripVertical size={14} style={{ color: 'var(--muted)', cursor: 'grab' }} />
                      <span
                        className="ptm-dot"
                        style={{ background: PRIORITY_COLOR[t.priority] }}
                      />
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: 14,
                          textDecoration: done ? 'line-through' : 'none',
                          opacity: done ? 0.6 : 1,
                        }}
                      >
                        {t.title}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 6,
                        flexWrap: 'wrap',
                        marginTop: 8,
                        fontSize: 12,
                      }}
                    >
                      {t.category && (
                        <button
                          className="ptm-meta"
                          onClick={(e) => {
                            e.stopPropagation()
                            onPickCategory(t.category)
                          }}
                        >
                          {t.category}
                        </button>
                      )}
                      {t.dueDate && (
                        <span className="ptm-meta" data-red={arrived && !done}>
                          {formatDue(t)}
                          {overdue && ' · overdue'}
                        </span>
                      )}
                    </div>
                    {(t.tags || []).length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                        {t.tags.map((tg) => (
                          <button
                            key={tg}
                            className="ptm-tagchip ptm-tagchip-sm"
                            style={{ '--tc': colorForTag(tg) }}
                            onClick={(e) => {
                              e.stopPropagation()
                              onPickTag(tg)
                            }}
                          >
                            <span className="ptm-tagdot" style={{ background: colorForTag(tg) }} />
                            {tg}
                          </button>
                        ))}
                      </div>
                    )}
                    {arrived && !done && t.risk && (
                      <div className="ptm-risk">
                        <AlertTriangle size={12} />
                        {t.risk}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ===========================================================================
// Table view (inline dropdowns + sortable headers)
// ===========================================================================
function TableView({ tasks, colorForTag, onUpdate, onEdit, onPickCategory, onPickTag }) {
  const [sort, setSort] = useState({ key: 'due', dir: 1 })

  const rows = useMemo(() => {
    const arr = [...tasks]
    const dir = sort.dir
    arr.sort((a, b) => {
      let av, bv
      switch (sort.key) {
        case 'status':
          av = STATUSES.indexOf(a.status)
          bv = STATUSES.indexOf(b.status)
          break
        case 'priority':
          av = PRIORITIES.indexOf(a.priority)
          bv = PRIORITIES.indexOf(b.priority)
          break
        case 'category':
          av = (a.category || '').toLowerCase()
          bv = (b.category || '').toLowerCase()
          break
        case 'due':
        default:
          av = a.dueDate ? dueDateTime(a).getTime() : Infinity
          bv = b.dueDate ? dueDateTime(b).getTime() : Infinity
      }
      if (av < bv) return -1 * dir
      if (av > bv) return 1 * dir
      return 0
    })
    return arr
  }, [tasks, sort])

  const Header = ({ k, children, style }) => (
    <th style={style}>
      <button className="ptm-th" onClick={() => toggle(k)}>
        {children}
        <ArrowUpDown
          size={12}
          style={{ opacity: sort.key === k ? 1 : 0.3 }}
        />
      </button>
    </th>
  )
  const toggle = (k) =>
    setSort((s) => (s.key === k ? { key: k, dir: -s.dir } : { key: k, dir: 1 }))

  return (
    <div className="ptm-card ptm-table-wrap" style={{ padding: 0 }}>
      <table className="ptm-table">
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Title</th>
            <Header k="status">Status</Header>
            <Header k="priority">Priority</Header>
            <Header k="category" style={{ textAlign: 'left' }}>Category</Header>
            <Header k="due" style={{ textAlign: 'left' }}>Due</Header>
            <th>Tags</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const arrived = dueArrived(t)
            const done = t.status === 'completed'
            const overdue = isOverdue(t)
            return (
              <tr key={t.id}>
                <td>
                  <span
                    style={{
                      fontWeight: 600,
                      textDecoration: done ? 'line-through' : 'none',
                      opacity: done ? 0.6 : 1,
                    }}
                  >
                    {t.title}
                  </span>
                  {arrived && !done && t.risk && (
                    <div
                      className="ptm-risk"
                      style={{ marginTop: 4, fontSize: 11.5 }}
                    >
                      <AlertTriangle size={11} />
                      {t.risk}
                    </div>
                  )}
                </td>
                <td>
                  <select
                    className="ptm-mini"
                    value={t.status}
                    onChange={(e) => onUpdate(t.id, { status: e.target.value })}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select
                    className="ptm-mini"
                    value={t.priority}
                    onChange={(e) => onUpdate(t.id, { priority: e.target.value })}
                    style={{ color: PRIORITY_COLOR[t.priority], fontWeight: 600 }}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {t.category ? (
                    <button className="ptm-meta" onClick={() => onPickCategory(t.category)}>
                      {t.category}
                    </button>
                  ) : (
                    <span style={{ color: 'var(--muted)' }}>—</span>
                  )}
                </td>
                <td>
                  {t.dueDate ? (
                    <span data-red={arrived && !done} className={arrived && !done ? 'ptm-meta' : ''}>
                      {formatDue(t)}
                      {overdue && ' · overdue'}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--muted)' }}>—</span>
                  )}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {(t.tags || []).map((tg) => (
                      <button
                        key={tg}
                        className="ptm-tagchip ptm-tagchip-sm"
                        style={{ '--tc': colorForTag(tg) }}
                        onClick={() => onPickTag(tg)}
                      >
                        <span className="ptm-tagdot" style={{ background: colorForTag(tg) }} />
                        {tg}
                      </button>
                    ))}
                  </div>
                </td>
                <td>
                  <button className="ptm-iconbtn" onClick={() => onEdit(t)} title="Edit">
                    <Pencil size={14} />
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ===========================================================================
// Modal
// ===========================================================================
function Modal({ children, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="ptm-overlay" onMouseDown={onClose}>
      <div
        className="ptm-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button className="ptm-iconbtn ptm-modal-x" onClick={onClose}>
          <X size={16} />
        </button>
        {children}
      </div>
    </div>
  )
}

// ===========================================================================
// Injected styles (hover/focus behaviours inline styles can't express)
// ===========================================================================
function StyleBlock() {
  return (
    <style>{`
.ptm-root *::-webkit-scrollbar { height: 8px; width: 8px; }
.ptm-root *::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 8px; }

/* Generic button helpers */
.ptm-iconbtn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; border-radius: 9px; cursor: pointer;
  background: transparent; border: 1px solid transparent; color: var(--text);
  transition: background 0.15s, border-color 0.15s, transform 0.1s;
}
.ptm-iconbtn:hover { background: var(--chip); border-color: var(--border); }
.ptm-iconbtn:active { transform: scale(0.92); }
.ptm-toggle[data-on="true"] { background: var(--chip); border-color: var(--border2); }

.ptm-textbtn {
  background: none; border: none; color: #8b5cf6; cursor: pointer;
  font-size: 13px; padding: 2px 4px; font-weight: 600;
}
.ptm-textbtn:hover { text-decoration: underline; }

.ptm-btn {
  display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px;
  border-radius: 10px; border: 1px solid var(--border2); background: var(--panel);
  color: var(--text); cursor: pointer; font-size: 13px; font-weight: 600;
  transition: transform 0.1s, filter 0.15s;
}
.ptm-btn:hover { filter: brightness(1.06); }
.ptm-btn:active { transform: scale(0.97); }
.ptm-primary { background: ${ACCENT}; border: none; color: #fff; }
.ptm-danger { color: #ef4444; border-color: rgba(239,68,68,0.4); background: transparent; }

.ptm-input {
  width: 100%; padding: 9px 11px; border-radius: 10px;
  border: 1px solid var(--border); background: var(--panel);
  color: var(--text); font-size: 13.5px; outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.ptm-input:focus { border-color: #8b5cf6; box-shadow: 0 0 0 3px rgba(139,92,246,0.15); }

/* Cards */
.ptm-card {
  background: var(--panel); border: 1px solid var(--border);
  border-radius: 16px; box-shadow: var(--shadow);
  transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
}
.ptm-card:hover { border-color: var(--border2); }
.ptm-card[data-overdue="true"] {
  border-color: rgba(239,68,68,0.5);
  box-shadow: 0 0 0 1px rgba(239,68,68,0.25), var(--shadow);
}

/* Add box */
.ptm-addbox {
  background: var(--panel); border: 1px solid var(--border);
  border-radius: 16px; box-shadow: var(--shadow); padding: 14px;
  transition: border-color 0.2s;
}
.ptm-addbox:hover, .ptm-addbox:focus-within { border-color: var(--border2); }
.ptm-addrow { display: flex; gap: 10px; }
.ptm-addtitle {
  flex: 1; padding: 11px 14px; border-radius: 11px; font-size: 15px;
  border: 1px solid var(--border); background: var(--bg);
  color: var(--text); outline: none;
}
.ptm-addtitle:focus { border-color: #8b5cf6; box-shadow: 0 0 0 3px rgba(139,92,246,0.15); }
.ptm-addbtn {
  display: inline-flex; align-items: center; gap: 6px; padding: 0 18px;
  border-radius: 11px; border: none; background: ${ACCENT}; color: #fff;
  font-weight: 600; font-size: 14px; cursor: pointer; transition: transform 0.1s, filter 0.15s;
}
.ptm-addbtn:hover { filter: brightness(1.07); }
.ptm-addbtn:active { transform: scale(0.97); }

.ptm-details {
  max-height: 0; overflow: hidden; opacity: 0;
  /* overflow flips back to hidden immediately on collapse so the animation clips */
  transition: max-height 0.3s ease, opacity 0.3s ease, margin-top 0.3s ease, overflow 0s;
}
.ptm-addbox:hover .ptm-details, .ptm-addbox:focus-within .ptm-details, .ptm-addbox[data-has-errors="true"] .ptm-details {
  max-height: 520px; opacity: 1; margin-top: 14px;
  /* once fully expanded, let the calendar / tag popups overflow the box */
  overflow: visible;
  transition: max-height 0.3s ease, opacity 0.3s ease, margin-top 0.3s ease, overflow 0s 0.3s;
}
.ptm-details-inner {
  display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;
  padding-top: 14px; border-top: 1px solid var(--border);
}

/* Priority picker */
.ptm-prio {
  display: inline-flex; align-items: center; gap: 5px; padding: 7px 10px;
  border-radius: 9px; border: 1px solid var(--border); background: var(--panel);
  color: var(--muted); cursor: pointer; font-size: 12.5px; text-transform: capitalize;
  transition: all 0.15s;
}
.ptm-prio[data-active="true"] {
  color: var(--text); border-color: var(--pc);
  box-shadow: inset 0 0 0 1px var(--pc);
}
.ptm-dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; flex: none; }

/* Pills + segment + search */
.ptm-pill {
  padding: 7px 13px; border-radius: 999px; border: 1px solid var(--border);
  background: var(--panel); color: var(--muted); cursor: pointer; font-size: 13px;
  transition: all 0.15s;
}
.ptm-pill:hover { color: var(--text); }
.ptm-pill[data-active="true"] {
  background: ${ACCENT}; color: #fff; border-color: transparent; font-weight: 600;
}
.ptm-search {
  display: flex; align-items: center; gap: 8px; padding: 7px 11px;
  border-radius: 11px; border: 1px solid var(--border); background: var(--panel);
  min-width: 180px;
}
.ptm-search input { border: none; background: transparent; outline: none; color: var(--text); font-size: 13.5px; width: 130px; }
.ptm-segment { display: inline-flex; padding: 3px; border-radius: 11px; background: var(--panel); border: 1px solid var(--border); gap: 2px; }
.ptm-segment button {
  display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px;
  border-radius: 8px; border: none; background: transparent; color: var(--muted);
  cursor: pointer; font-size: 13px; transition: all 0.15s;
}
.ptm-segment button[data-active="true"] { background: ${ACCENT}; color: #fff; }
.ptm-seg-label { font-weight: 600; }

/* Category bars */
.ptm-catbar {
  text-align: left; padding: 11px 13px; border-radius: 13px;
  border: 1px solid var(--border); background: var(--panel); cursor: pointer;
  color: var(--text); transition: border-color 0.15s, transform 0.1s;
}
.ptm-catbar:hover { border-color: var(--border2); transform: translateY(-1px); }
.ptm-track { height: 7px; border-radius: 999px; background: var(--border); overflow: hidden; }
.ptm-fill { height: 100%; border-radius: 999px; background: ${ACCENT}; transition: width 0.5s ease; }

/* Meta chips */
.ptm-meta {
  border: 1px solid var(--border); background: var(--chip); color: var(--text);
  padding: 3px 8px; border-radius: 999px; cursor: pointer; font-size: 12px;
  transition: border-color 0.15s;
}
.ptm-meta:hover { border-color: var(--border2); }
.ptm-meta[data-red="true"], [data-red="true"] { color: #ef4444; border-color: rgba(239,68,68,0.4); font-weight: 600; }

/* Tag chips */
.ptm-tagchip {
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px 3px 6px;
  border-radius: 999px; font-size: 12px; cursor: pointer; position: relative;
  background: color-mix(in srgb, var(--tc) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--tc) 35%, transparent); color: var(--text);
}
.ptm-tagchip-sm { padding: 2px 8px 2px 6px; }
.ptm-tagdot { width: 9px; height: 9px; border-radius: 999px; border: none; cursor: pointer; padding: 0; flex: none; }
.ptm-tagx { background: none; border: none; color: var(--muted); cursor: pointer; display: inline-flex; padding: 0; }
.ptm-tagx:hover { color: var(--text); }

/* Tag input */
.ptm-taginput {
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
  padding: 7px 9px; border-radius: 10px; border: 1px solid var(--border);
  background: var(--panel); cursor: text; min-height: 38px;
}
.ptm-taginput:focus-within { border-color: #8b5cf6; box-shadow: 0 0 0 3px rgba(139,92,246,0.15); }
.ptm-taginput-field { flex: 1; min-width: 80px; border: none; background: transparent; outline: none; color: var(--text); font-size: 13px; }
.ptm-tagmenu {
  position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; right: 0;
  background: var(--pop); border: 1px solid var(--border2); border-radius: 11px;
  box-shadow: var(--shadow); padding: 5px; display: grid; gap: 2px; max-height: 220px; overflow: auto;
}
.ptm-tagopt {
  display: flex; align-items: center; gap: 8px; padding: 7px 9px; border-radius: 8px;
  border: none; background: transparent; color: var(--text); cursor: pointer; font-size: 13px; text-align: left;
}
.ptm-tagopt:hover { background: var(--chip); }

/* Swatches */
.ptm-swatches {
  position: absolute; z-index: 40; top: calc(100% + 6px); left: 0;
  display: grid; grid-template-columns: repeat(5, 18px); gap: 6px; padding: 8px;
  background: var(--pop); border: 1px solid var(--border2); border-radius: 10px; box-shadow: var(--shadow);
}
.ptm-swatch { width: 18px; height: 18px; border-radius: 999px; border: 2px solid transparent; cursor: pointer; padding: 0; }
.ptm-swatch[data-active="true"] { border-color: var(--text); }

/* Checkbox */
.ptm-check {
  width: 22px; height: 22px; border-radius: 7px; border: 2px solid var(--border2);
  background: transparent; cursor: pointer; display: inline-flex; align-items: center;
  justify-content: center; color: #fff; flex: none; margin-top: 1px; transition: all 0.15s;
}
.ptm-check[data-done="true"] { background: ${ACCENT}; border-color: transparent; }

/* Risk */
.ptm-risk {
  display: flex; align-items: center; gap: 6px; margin-top: 9px; padding: 7px 10px;
  border-radius: 9px; font-size: 12.5px; color: #ef4444;
  background: rgba(239,68,68,0.10); border: 1px solid rgba(239,68,68,0.25);
}

/* Calendar */
.ptm-datebtn { display: flex; align-items: center; gap: 7px; cursor: pointer; text-align: left; }
.ptm-clear { margin-left: auto; color: var(--muted); }
.ptm-clear:hover { color: var(--text); }
.ptm-cal {
  position: absolute; z-index: 40; top: calc(100% + 6px); left: 0; width: 240px;
  background: var(--pop); border: 1px solid var(--border2); border-radius: 14px;
  box-shadow: var(--shadow); padding: 12px;
}
.ptm-cal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.ptm-cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.ptm-cal-dow { color: var(--muted); font-size: 11px; text-align: center; margin-bottom: 4px; }
.ptm-cal-dow div { padding: 2px 0; }
.ptm-day {
  aspect-ratio: 1; border: none; background: transparent; color: var(--text);
  border-radius: 8px; cursor: pointer; font-size: 12.5px; transition: background 0.12s;
}
.ptm-day:hover { background: var(--chip); }
.ptm-day[data-today="true"] { box-shadow: inset 0 0 0 1px var(--border2); }
.ptm-day[data-selected="true"] { background: ${ACCENT}; color: #fff; }
.ptm-cal-time { display: flex; align-items: center; gap: 6px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border); }
.ptm-timesel { width: auto; padding: 5px 6px; }

/* Board */
.ptm-board {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px; align-items: start;
}
.ptm-col {
  background: var(--panel); border: 1px solid var(--border); border-radius: 16px;
  padding: 12px; transition: border-color 0.15s, background 0.15s; min-width: 0;
}
.ptm-col[data-over="true"] { border-color: #8b5cf6; background: var(--panel2); }
.ptm-col-head { display: flex; align-items: center; justify-content: space-between; font-weight: 700; font-size: 13px; margin-bottom: 12px; padding: 0 2px; }
.ptm-count { font-size: 12px; color: var(--muted); background: var(--chip); border-radius: 999px; padding: 1px 8px; }
.ptm-bcard {
  background: var(--bg); border: 1px solid var(--border); border-radius: 12px; padding: 11px;
  cursor: pointer; transition: transform 0.1s, box-shadow 0.15s, border-color 0.15s;
}
.ptm-bcard:hover { border-color: var(--border2); box-shadow: var(--shadow); }
.ptm-bcard:active { transform: scale(0.99); }
.ptm-bcard[data-overdue="true"] { border-color: rgba(239,68,68,0.5); }

/* Table */
.ptm-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%; }
.ptm-table { width: 100%; min-width: 760px; border-collapse: collapse; font-size: 13px; }
.ptm-table td:nth-child(5), .ptm-table td:nth-child(5) span { white-space: nowrap; }
.ptm-edit-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ptm-table th { text-align: center; padding: 12px 12px; color: var(--muted); font-weight: 600; border-bottom: 1px solid var(--border); white-space: nowrap; }
.ptm-table td { padding: 11px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
.ptm-table tr:last-child td { border-bottom: none; }
.ptm-table tbody tr:hover { background: var(--chip); }
.ptm-th { display: inline-flex; align-items: center; gap: 5px; background: none; border: none; color: inherit; cursor: pointer; font: inherit; font-weight: 600; }
.ptm-mini { padding: 5px 7px; border-radius: 8px; border: 1px solid var(--border); background: var(--panel); color: var(--text); font-size: 12.5px; cursor: pointer; outline: none; text-transform: capitalize; }

/* Modal */
.ptm-overlay {
  position: fixed; inset: 0; z-index: 100; background: rgba(0,0,0,0.5);
  display: flex; align-items: flex-start; justify-content: center; padding: 40px 16px; overflow: auto;
  backdrop-filter: blur(3px);
}
.ptm-modal {
  position: relative; width: 100%; max-width: 540px; background: var(--pop);
  border: 1px solid var(--border2); border-radius: 18px; box-shadow: var(--shadow);
  padding: 22px; color: var(--text); animation: ptm-pop 0.18s ease;
}
.ptm-modal-x { position: absolute; top: 12px; right: 12px; }
@keyframes ptm-pop { from { transform: translateY(8px) scale(0.98); opacity: 0; } to { transform: none; opacity: 1; } }

@media (max-width: 900px) {
  .ptm-board { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .ptm-details-inner { grid-template-columns: 1fr 1fr; }
  .ptm-board {
    display: flex !important;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scroll-snap-type: x mandatory;
    gap: 12px;
    padding-bottom: 8px;
  }
  .ptm-col {
    flex: 0 0 84vw;
    max-width: 340px;
    scroll-snap-align: start;
  }
  .ptm-seg-label { display: none; }
}
@media (max-width: 520px) {
  .ptm-details-inner { grid-template-columns: 1fr; }
  .ptm-edit-grid { grid-template-columns: 1fr; }
}
`}</style>
  )
}
