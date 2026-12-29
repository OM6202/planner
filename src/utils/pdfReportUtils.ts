import type { jsPDF as JsPDFInstance } from 'jspdf';
import type { GardenProgress, GoalItem } from '../types/planner';
import { formatYearMonthLabel } from './analyticsUtils';
import { BADGE_DEFINITIONS } from './gardenUtils';
import { formatCsvIsoDate } from './reportExportUtils';
import type { PeriodComparisonMetric, PeriodicReportData } from './reportInsightsUtils';
import { formatINR } from './travelUtils';

// =============================================================================
// Brand Palette & Page Geometry (A4 Portrait, Vector-Only Editorial Layout)
// =============================================================================

type RGB = readonly [number, number, number];

const COLORS = {
  brand: [115, 91, 196] as RGB, // #735BC4 Lavender
  brandDark: [76, 54, 150] as RGB, // #4C3696 Deep Indigo-Lavender
  brandSoft: [239, 235, 249] as RGB, // #EFEBF9 Soft Lavender
  sky: [63, 127, 184] as RGB, // #3F7FB8
  skySoft: [229, 241, 250] as RGB, // #E5F1FA
  mint: [47, 141, 106] as RGB, // #2F8D6A
  mintSoft: [227, 244, 236] as RGB, // #E3F4EC
  pink: [192, 86, 126] as RGB, // #C0567E
  pinkSoft: [250, 232, 239] as RGB, // #FAE8EF
  honey: [166, 123, 47] as RGB, // #A67B2F
  honeySoft: [247, 240, 223] as RGB, // #F7F0DF
  ink: [30, 27, 46] as RGB, // #1E1B2E
  secondary: [91, 85, 107] as RGB, // #5B556B
  muted: [123, 117, 138] as RGB, // #7B758A
  surface: [250, 249, 246] as RGB, // #FAF9F6
  card: [255, 255, 255] as RGB, // #FFFFFF
  track: [235, 232, 224] as RGB, // #EBE8E0
  border: [228, 224, 214] as RGB, // #E4E0D6
  white: [255, 255, 255] as RGB,
} as const;

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 14;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 182 mm
const CONTENT_TOP_SUBSEQUENT = 22;
const CONTENT_BOTTOM = PAGE_H - 18; // Reserve footer band

const BADGE_TITLE_MAP = new Map<string, string>(
  BADGE_DEFINITIONS.map((b) => [b.id, b.title])
);

// =============================================================================
// Safe Text & Filename Helpers
// =============================================================================

/**
 * Normalizes Unicode strings for jsPDF's built-in Helvetica (WinAnsi/Latin-1)
 * so currency symbols, dashes, arrows, and user-entered text render cleanly
 * without garbled glyphs.
 */
export function safePdfText(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/\u20B9/g, 'INR ')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00B7/g, '|')
    .replace(/\u2022/g, '*')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfCurrency(amount: number): string {
  return safePdfText(formatINR(amount));
}

function sanitizeFilenameSegment(value: string): string {
  return (
    value
      .replace(/[^a-zA-Z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'report'
  );
}

export function buildPdfReportFilename(report: PeriodicReportData): string {
  const start = formatCsvIsoDate(report.currentRange.startDate);
  const end = formatCsvIsoDate(report.currentRange.endDate);
  if (report.kind === 'weekly') {
    const suffix =
      start && end ? `${start}-to-${end}` : sanitizeFilenameSegment(report.periodLabel);
    return `MY-2027-Weekly-Report-${suffix}.pdf`;
  }
  const monthKey = start ? start.slice(0, 7) : sanitizeFilenameSegment(report.periodLabel);
  return `MY-2027-Monthly-Report-${monthKey}.pdf`;
}

// =============================================================================
// Public Input / Output Types
// =============================================================================

export interface BuildPdfReportInput {
  report: PeriodicReportData;
  goals: readonly GoalItem[];
  gardenProgress: GardenProgress;
  userName?: string;
  todayISO: string;
}

export interface PdfReportBuildResult {
  doc: JsPDFInstance;
  filename: string;
  pageCount: number;
}

// =============================================================================
// Vector Layout Primitives
// =============================================================================

function setFill(doc: JsPDFInstance, rgb: RGB): void {
  doc.setFillColor(rgb[0], rgb[1], rgb[2]);
}

function setDraw(doc: JsPDFInstance, rgb: RGB): void {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
}

function setText(doc: JsPDFInstance, rgb: RGB): void {
  doc.setTextColor(rgb[0], rgb[1], rgb[2]);
}

function comparisonColor(metric: PeriodComparisonMetric): RGB {
  if (metric.sentiment === 'positive') return COLORS.mint;
  if (metric.sentiment === 'negative') return COLORS.pink;
  return COLORS.muted;
}

class PdfCursor {
  doc: JsPDFInstance;
  y = 0;

  constructor(doc: JsPDFInstance) {
    this.doc = doc;
  }

  ensureSpace(neededMm: number): void {
    if (this.y + neededMm > CONTENT_BOTTOM) {
      this.doc.addPage();
      this.y = CONTENT_TOP_SUBSEQUENT;
    }
  }

  drawSectionHeader(title: string, subtitle: string, accent: RGB = COLORS.brand): void {
    this.ensureSpace(16);
    setFill(this.doc, accent);
    this.doc.roundedRect(MARGIN_X, this.y, 2.2, 7.5, 1, 1, 'F');

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(12);
    setText(this.doc, COLORS.ink);
    this.doc.text(safePdfText(title), MARGIN_X + 4.8, this.y + 4.2);

    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8.2);
    setText(this.doc, COLORS.muted);
    this.doc.text(safePdfText(subtitle), MARGIN_X + 4.8, this.y + 7.9);

    this.y += 10.5;
  }

  drawProgressBar(
    x: number,
    y: number,
    w: number,
    h: number,
    percent: number,
    color: RGB
  ): void {
    const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
    setFill(this.doc, COLORS.track);
    this.doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F');
    if (clamped > 0) {
      const fillW = Math.max(h, (w * clamped) / 100);
      setFill(this.doc, color);
      this.doc.roundedRect(x, y, Math.min(w, fillW), h, h / 2, h / 2, 'F');
    }
  }

  drawNoteBox(text: string, bg: RGB = COLORS.brandSoft, textColor: RGB = COLORS.secondary): void {
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(7.8);
    const lines = this.doc.splitTextToSize(safePdfText(text), CONTENT_W - 8) as string[];
    const h = Math.max(9, lines.length * 3.6 + 4.5);
    this.ensureSpace(h + 3);
    setFill(this.doc, bg);
    setDraw(this.doc, COLORS.border);
    this.doc.roundedRect(MARGIN_X, this.y, CONTENT_W, h, 2.2, 2.2, 'F');
    setText(this.doc, textColor);
    this.doc.text(lines, MARGIN_X + 4, this.y + 4.6);
    this.y += h + 3;
  }

  drawCardBox(x: number, y: number, w: number, h: number, fill: RGB = COLORS.card): void {
    setFill(this.doc, fill);
    setDraw(this.doc, COLORS.border);
    this.doc.setLineWidth(0.25);
    this.doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');
  }
}

// =============================================================================
// Section Builders (Strictly Reuses PeriodicReportData — Zero Duplicated Logic)
// =============================================================================

function drawCoverBanner(
  cursor: PdfCursor,
  report: PeriodicReportData,
  userName: string | undefined,
  todayISO: string
): void {
  const doc = cursor.doc;
  const bannerH = 44;

  // Main deep indigo-lavender banner
  setFill(doc, COLORS.brandDark);
  doc.roundedRect(MARGIN_X, 13, CONTENT_W, bannerH, 3.5, 3.5, 'F');

  // Subtle decorative right accent panel
  setFill(doc, COLORS.brand);
  doc.roundedRect(MARGIN_X + CONTENT_W - 56, 13, 56, bannerH, 3.5, 3.5, 'F');
  doc.rect(MARGIN_X + CONTENT_W - 56, 13, 6, bannerH, 'F');

  // Thin mint bottom rule inside banner
  setFill(doc, COLORS.mint);
  doc.rect(MARGIN_X, 13 + bannerH - 2, CONTENT_W, 2, 'F');

  // Left typography
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  setText(doc, [220, 211, 252]);
  doc.text('MY 2027 - LIFE PLANNER', MARGIN_X + 7, 22.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  setText(doc, COLORS.white);
  doc.text(
    report.kind === 'weekly' ? 'Weekly Summary Report' : 'Monthly Summary Report',
    MARGIN_X + 7,
    32
  );

  const isoStart = formatCsvIsoDate(report.currentRange.startDate);
  const isoEnd = formatCsvIsoDate(report.currentRange.endDate);
  const rangeMeta = isoStart && isoEnd ? ` (${isoStart} to ${isoEnd})` : '';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  setText(doc, [242, 240, 247]);
  doc.text(safePdfText(`${report.periodLabel}${rangeMeta}`), MARGIN_X + 7, 39.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  setText(doc, [220, 211, 252]);
  const periodTypeDesc =
    report.kind === 'weekly' ? 'Monday - Sunday period' : 'Full calendar month';
  doc.text(
    safePdfText(`${periodTypeDesc} | Compared with ${report.previousPeriodLabel}`),
    MARGIN_X + 7,
    46.5
  );

  // Right metadata block
  const rightX = MARGIN_X + CONTENT_W - 51;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  setText(doc, [235, 229, 252]);
  doc.text('PREPARED FOR', rightX, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  setText(doc, COLORS.white);
  const displayName = safePdfText(userName) || 'Planner Member';
  doc.text(displayName.slice(0, 22), rightX, 29.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  setText(doc, [235, 229, 252]);
  doc.text('GENERATED ON', rightX, 38);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  setText(doc, COLORS.white);
  doc.text(formatCsvIsoDate(todayISO) || safePdfText(todayISO), rightX, 43.2);

  cursor.y = 13 + bannerH + 7;
}

function drawSummaryKpiCards(cursor: PdfCursor, report: PeriodicReportData): void {
  const { current, comparisons, currentScore, kind } = report;
  const gap = 3.5;
  const cardW = (CONTENT_W - gap * 3) / 4;
  const cardH = 27;

  cursor.ensureSpace(cardH + 5);
  const startY = cursor.y;

  const cards: Array<{
    label: string;
    value: string;
    subtext: string;
    comparison: PeriodComparisonMetric;
    accent: RGB;
  }> = [
    {
      label: kind === 'weekly' ? 'WEEKLY SCORE' : 'MONTHLY SCORE',
      value: currentScore.score !== null ? `${currentScore.score}/100` : '--',
      subtext:
        currentScore.score !== null
          ? `${currentScore.components.length} active domains`
          : 'No scored data',
      comparison: comparisons.productivityScore,
      accent: COLORS.brand,
    },
    {
      label: 'TASKS COMPLETED',
      value: String(current.productivity.completedTasks),
      subtext: `${current.productivity.pendingTasks} pending | ${current.productivity.overdueTasks} overdue`,
      comparison: comparisons.tasksCompleted,
      accent: COLORS.mint,
    },
    {
      label: 'STUDY HOURS',
      value: `${current.study.totalFocusHours.toFixed(1)}h`,
      subtext: `${current.study.totalSessions} session${current.study.totalSessions === 1 ? '' : 's'} logged`,
      comparison: comparisons.studyHours,
      accent: COLORS.sky,
    },
    {
      label: 'HABIT COMPLETION',
      value:
        current.habits.totalHabits > 0
          ? `${Math.round(current.habits.overallConsistencyRate)}%`
          : '--',
      subtext: `${current.habits.totalCompletionsInRange} check-ins`,
      comparison: comparisons.habitRate,
      accent: COLORS.honey,
    },
  ];

  cards.forEach((c, idx) => {
    const x = MARGIN_X + idx * (cardW + gap);
    cursor.drawCardBox(x, startY, cardW, cardH, COLORS.surface);

    // Top accent bar
    setFill(cursor.doc, c.accent);
    cursor.doc.rect(x + 2, startY, cardW - 4, 1.4, 'F');

    cursor.doc.setFont('helvetica', 'bold');
    cursor.doc.setFontSize(6.6);
    setText(cursor.doc, COLORS.muted);
    cursor.doc.text(c.label, x + 3.2, startY + 6.2);

    cursor.doc.setFont('helvetica', 'bold');
    cursor.doc.setFontSize(14.5);
    setText(cursor.doc, COLORS.ink);
    cursor.doc.text(safePdfText(c.value), x + 3.2, startY + 13.5);

    cursor.doc.setFont('helvetica', 'normal');
    cursor.doc.setFontSize(6.8);
    setText(cursor.doc, COLORS.secondary);
    cursor.doc.text(safePdfText(c.subtext), x + 3.2, startY + 18.2);

    cursor.doc.setFont('helvetica', 'bold');
    cursor.doc.setFontSize(6.4);
    setText(cursor.doc, comparisonColor(c.comparison));
    const deltaLines = cursor.doc.splitTextToSize(
      safePdfText(c.comparison.displayText),
      cardW - 6.4
    ) as string[];
    cursor.doc.text(deltaLines.slice(0, 2), x + 3.2, startY + 22.4);
  });

  cursor.y = startY + cardH + 7;
}

function drawBulletListCard(
  cursor: PdfCursor,
  title: string,
  items: readonly string[],
  emptyText: string,
  accent: RGB,
  bg: RGB
): void {
  const doc = cursor.doc;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);

  const linesToDraw = items.length > 0 ? items : [emptyText];
  const wrappedEntries = linesToDraw.map((item) =>
    doc.splitTextToSize(safePdfText(item), CONTENT_W - 14) as string[]
  );
  const totalLines = wrappedEntries.reduce((sum, l) => sum + l.length, 0);
  const boxH = 10 + totalLines * 3.8 + wrappedEntries.length * 1.1;

  cursor.ensureSpace(boxH + 3);
  const startY = cursor.y;
  cursor.drawCardBox(MARGIN_X, startY, CONTENT_W, boxH, bg);

  // Left accent bar
  setFill(doc, accent);
  doc.roundedRect(MARGIN_X, startY, 1.8, boxH, 1, 1, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  setText(doc, COLORS.ink);
  doc.text(safePdfText(title), MARGIN_X + 5.5, startY + 6.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  let textY = startY + 11;
  wrappedEntries.forEach((lines) => {
    setFill(doc, accent);
    doc.circle(MARGIN_X + 6.4, textY - 1.1, 0.75, 'F');
    setText(doc, items.length > 0 ? COLORS.ink : COLORS.muted);
    doc.text(lines, MARGIN_X + 9.2, textY);
    textY += lines.length * 3.8 + 1.1;
  });

  cursor.y = startY + boxH + 3.5;
}

function drawProductivitySection(cursor: PdfCursor, report: PeriodicReportData): void {
  const p = report.current.productivity;
  cursor.drawSectionHeader(
    '1. Productivity & Tasks',
    `${p.completedTasks} completed | ${p.pendingTasks} pending | ${p.overdueTasks} overdue | ${Math.round(p.completionRate)}% completion rate`,
    COLORS.mint
  );

  if (p.totalTasks === 0) {
    cursor.drawNoteBox('No tasks scheduled or completed during this period.', COLORS.surface, COLORS.muted);
    return;
  }

  cursor.ensureSpace(16);
  const doc = cursor.doc;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  setText(doc, COLORS.secondary);
  doc.text(
    `Overall task completion: ${p.completedTasks} of ${p.totalTasks} (${Math.round(p.completionRate)}%)`,
    MARGIN_X,
    cursor.y + 3
  );
  cursor.drawProgressBar(MARGIN_X, cursor.y + 4.8, CONTENT_W, 3.2, p.completionRate, COLORS.mint);
  cursor.y += 11;

  // Priority & Category side-by-side summary
  const halfW = (CONTENT_W - 6) / 2;
  const maxRows = Math.max(p.byPriority.length, Math.min(5, p.byCategory.length));
  if (maxRows > 0) {
    const blockH = 9 + maxRows * 5.2;
    cursor.ensureSpace(blockH + 3);
    const topY = cursor.y;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    setText(doc, COLORS.muted);
    doc.text('BY PRIORITY', MARGIN_X, topY + 3.5);
    doc.text('TOP CATEGORIES', MARGIN_X + halfW + 6, topY + 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    p.byPriority.slice(0, 5).forEach((b, i) => {
      const ry = topY + 8.5 + i * 5.2;
      setText(doc, COLORS.ink);
      doc.text(safePdfText(b.key), MARGIN_X, ry);
      setText(doc, COLORS.secondary);
      doc.text(
        `${b.completed}/${b.total} (${Math.round(b.completionRate)}%)`,
        MARGIN_X + halfW,
        ry,
        { align: 'right' }
      );
    });

    p.byCategory.slice(0, 5).forEach((b, i) => {
      const ry = topY + 8.5 + i * 5.2;
      const cx = MARGIN_X + halfW + 6;
      setText(doc, COLORS.ink);
      doc.text(safePdfText(b.key).slice(0, 26), cx, ry);
      setText(doc, COLORS.secondary);
      doc.text(
        `${b.completed}/${b.total} (${Math.round(b.completionRate)}%)`,
        cx + halfW,
        ry,
        { align: 'right' }
      );
    });

    cursor.y = topY + blockH;
  }

  cursor.y += 2;
}

function drawStudySection(cursor: PdfCursor, report: PeriodicReportData): void {
  const s = report.current.study;
  cursor.drawSectionHeader(
    '2. Study & Focus Sessions',
    `${s.totalFocusHours.toFixed(1)} hrs | ${s.totalSessions} sessions (${s.focusSessionCount} Pomodoro, ${s.studyLogCount} manual) | Avg ${Math.round(s.averageSessionMinutes)} min`,
    COLORS.sky
  );

  if (s.totalSessions === 0) {
    cursor.drawNoteBox(
      'No focus or manual study sessions recorded in this period. Break durations are excluded from study totals.',
      COLORS.surface,
      COLORS.muted
    );
    return;
  }

  const doc = cursor.doc;
  const subjects = s.subjectDistribution.slice(0, 8);
  const rowH = 6.2;
  const needed = 6 + subjects.length * rowH + 6;
  cursor.ensureSpace(needed);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  setText(doc, COLORS.muted);
  doc.text('SUBJECT BREAKDOWN', MARGIN_X, cursor.y + 3);
  doc.text(`${s.activeDays} active study day${s.activeDays === 1 ? '' : 's'}`, MARGIN_X + CONTENT_W, cursor.y + 3, {
    align: 'right',
  });
  cursor.y += 5.5;

  subjects.forEach((subj) => {
    cursor.ensureSpace(rowH + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    setText(doc, COLORS.ink);
    doc.text(safePdfText(subj.subject).slice(0, 32), MARGIN_X, cursor.y + 3.2);

    cursor.drawProgressBar(MARGIN_X + 62, cursor.y + 1.1, 70, 2.6, subj.sharePercent, COLORS.sky);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    setText(doc, COLORS.secondary);
    doc.text(
      `${subj.hours.toFixed(1)}h | ${subj.sessions} sess (${Math.round(subj.sharePercent)}%)`,
      MARGIN_X + CONTENT_W,
      cursor.y + 3.2,
      { align: 'right' }
    );
    cursor.y += rowH;
  });

  cursor.y += 1.5;
  cursor.drawNoteBox(
    'Note: Pomodoro break durations are not stored in study_sessions and are excluded from study hours.',
    COLORS.skySoft,
    COLORS.secondary
  );
}

function drawHabitsSection(cursor: PdfCursor, report: PeriodicReportData): void {
  const h = report.current.habits;
  const bestCurrent = h.perHabit.reduce((m, item) => Math.max(m, item.currentStreak), 0);
  const longestMax = h.perHabit.reduce((m, item) => Math.max(m, item.longestStreak), 0);

  cursor.drawSectionHeader(
    '3. Habits & Streaks',
    `${Math.round(h.overallConsistencyRate)}% overall consistency | ${h.totalCompletionsInRange} check-ins | Best streak: ${bestCurrent}d (max ${longestMax}d)`,
    COLORS.mint
  );

  if (h.perHabit.length === 0) {
    cursor.drawNoteBox('No habits tracked yet.', COLORS.surface, COLORS.muted);
    return;
  }

  const doc = cursor.doc;
  // Table header
  cursor.ensureSpace(12);
  setFill(doc, COLORS.surface);
  doc.rect(MARGIN_X, cursor.y, CONTENT_W, 6.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  setText(doc, COLORS.muted);
  doc.text('HABIT', MARGIN_X + 2, cursor.y + 4.2);
  doc.text('CONSISTENCY', MARGIN_X + 94, cursor.y + 4.2);
  doc.text('CHECK-INS', MARGIN_X + 132, cursor.y + 4.2, { align: 'right' });
  doc.text('CURRENT / LONGEST', MARGIN_X + CONTENT_W - 2, cursor.y + 4.2, { align: 'right' });
  cursor.y += 6.5;

  h.perHabit.slice(0, 10).forEach((item, idx) => {
    cursor.ensureSpace(6.2);
    if (idx % 2 === 1) {
      setFill(doc, [252, 251, 249]);
      doc.rect(MARGIN_X, cursor.y, CONTENT_W, 5.8, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    setText(doc, COLORS.ink);
    doc.text(safePdfText(item.title).slice(0, 38), MARGIN_X + 2, cursor.y + 4);

    cursor.drawProgressBar(MARGIN_X + 94, cursor.y + 1.8, 22, 2.3, item.consistencyRate, COLORS.mint);
    doc.setFontSize(7.5);
    setText(doc, COLORS.secondary);
    doc.text(`${Math.round(item.consistencyRate)}%`, MARGIN_X + 118, cursor.y + 4);
    doc.text(String(item.completedInRange), MARGIN_X + 132, cursor.y + 4, { align: 'right' });
    doc.text(`${item.currentStreak}d / ${item.longestStreak}d`, MARGIN_X + CONTENT_W - 2, cursor.y + 4, {
      align: 'right',
    });
    cursor.y += 5.8;
  });

  cursor.y += 3.5;
}

function drawGoalsSection(
  cursor: PdfCursor,
  report: PeriodicReportData,
  goals: readonly GoalItem[]
): void {
  const g = report.current.goals;
  cursor.drawSectionHeader(
    '4. Goals Progress (Current Snapshot)',
    `${g.completedGoals} completed | ${g.activeGoals} active | ${g.overdueGoals} overdue | ${Math.round(g.averageProgress)}% average progress`,
    COLORS.brand
  );

  cursor.drawNoteBox(
    'Goals store only current completion percentage; historical progress snapshots are not recorded, so period-over-period goal improvement claims are omitted.',
    COLORS.brandSoft,
    COLORS.secondary
  );

  if (goals.length === 0) {
    return;
  }

  const doc = cursor.doc;
  goals.slice(0, 8).forEach((goal) => {
    cursor.ensureSpace(6.8);
    const pct = Math.min(100, Math.max(0, Math.round(Number(goal.progress) || 0)));
    const target = formatCsvIsoDate(goal.targetDate);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    setText(doc, COLORS.ink);
    doc.text(safePdfText(goal.title).slice(0, 38), MARGIN_X, cursor.y + 3.4);

    if (target) {
      doc.setFontSize(7.2);
      setText(doc, COLORS.muted);
      doc.text(`Target: ${target}`, MARGIN_X + 95, cursor.y + 3.4);
    }

    cursor.drawProgressBar(
      MARGIN_X + 128,
      cursor.y + 1.3,
      38,
      2.4,
      pct,
      pct >= 100 ? COLORS.mint : COLORS.brand
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    setText(doc, COLORS.secondary);
    doc.text(`${pct}%`, MARGIN_X + CONTENT_W, cursor.y + 3.4, { align: 'right' });
    cursor.y += 6.2;
  });

  cursor.y += 3;
}

function drawFinanceAndTravelSections(cursor: PdfCursor, report: PeriodicReportData): void {
  const { current, comparisons, categorySpendingDeltas, kind } = report;
  const fin = current.finance;
  const doc = cursor.doc;

  cursor.drawSectionHeader(
    '5. Financial Summary (Excludes Travel)',
    `${fin.transactionCount} ordinary transaction${fin.transactionCount === 1 ? '' : 's'} (${fin.incomeCount} income, ${fin.expenseCount} expense) | Travel reported separately below`,
    COLORS.honey
  );

  // 3-card strip: Income, Expenses, Net Savings
  const gap = 4;
  const w = (CONTENT_W - gap * 2) / 3;
  const h = 21;
  cursor.ensureSpace(h + 4);
  const topY = cursor.y;

  const strip: Array<{ label: string; value: string; comp: PeriodComparisonMetric; accent: RGB }> = [
    { label: 'INCOME', value: pdfCurrency(fin.totalIncome), comp: comparisons.income, accent: COLORS.mint },
    { label: 'EXPENSES', value: pdfCurrency(fin.totalExpenses), comp: comparisons.expenses, accent: COLORS.pink },
    { label: 'NET SAVINGS', value: pdfCurrency(fin.netSavings), comp: comparisons.netSavings, accent: COLORS.brand },
  ];

  strip.forEach((box, idx) => {
    const x = MARGIN_X + idx * (w + gap);
    cursor.drawCardBox(x, topY, w, h, COLORS.surface);
    setFill(doc, box.accent);
    doc.rect(x + 2, topY, w - 4, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    setText(doc, COLORS.muted);
    doc.text(box.label, x + 3.2, topY + 5.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    setText(doc, COLORS.ink);
    doc.text(box.value, x + 3.2, topY + 12.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    setText(doc, comparisonColor(box.comp));
    const lines = doc.splitTextToSize(safePdfText(box.comp.displayText), w - 6.4) as string[];
    doc.text(lines[0] ?? '', x + 3.2, topY + 17.4);
  });

  cursor.y = topY + h + 4;

  // Monthly budget check
  const overallBudget = fin.budgetComparison.overallBudget;
  if (kind === 'monthly' && overallBudget !== null) {
    const bc = fin.budgetComparison;
    cursor.ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    setText(doc, COLORS.ink);
    doc.text(
      safePdfText(
        `Monthly Budget Check (${formatYearMonthLabel(bc.month)}): ${pdfCurrency(bc.overallActual)} / ${pdfCurrency(overallBudget)} (${Math.round(bc.overallUtilizationPercent ?? 0)}% used)`
      ),
      MARGIN_X,
      cursor.y + 3
    );
    cursor.drawProgressBar(
      MARGIN_X,
      cursor.y + 4.8,
      CONTENT_W,
      2.8,
      bc.overallUtilizationPercent ?? 0,
      bc.isOverallOverBudget ? COLORS.pink : COLORS.mint
    );
    cursor.y += 11;
  }

  // Category-wise spending comparison
  if (categorySpendingDeltas.length > 0) {
    cursor.ensureSpace(12);
    setFill(doc, COLORS.surface);
    doc.rect(MARGIN_X, cursor.y, CONTENT_W, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    setText(doc, COLORS.muted);
    doc.text('CATEGORY', MARGIN_X + 2, cursor.y + 4.1);
    doc.text('CURRENT', MARGIN_X + 106, cursor.y + 4.1, { align: 'right' });
    doc.text(kind === 'weekly' ? 'PREV WEEK' : 'PREV MONTH', MARGIN_X + 142, cursor.y + 4.1, {
      align: 'right',
    });
    doc.text('CHANGE', MARGIN_X + CONTENT_W - 2, cursor.y + 4.1, { align: 'right' });
    cursor.y += 6.2;

    categorySpendingDeltas.slice(0, 10).forEach((cat, idx) => {
      cursor.ensureSpace(5.8);
      if (idx % 2 === 1) {
        setFill(doc, [252, 251, 249]);
        doc.rect(MARGIN_X, cursor.y, CONTENT_W, 5.5, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      setText(doc, COLORS.ink);
      doc.text(safePdfText(cat.category).slice(0, 32), MARGIN_X + 2, cursor.y + 3.9);
      doc.text(pdfCurrency(cat.currentAmount), MARGIN_X + 106, cursor.y + 3.9, { align: 'right' });
      setText(doc, COLORS.secondary);
      doc.text(
        cat.previousAmount > 0 ? pdfCurrency(cat.previousAmount) : '--',
        MARGIN_X + 142,
        cursor.y + 3.9,
        { align: 'right' }
      );
      if (cat.previousAmount > 0) {
        const deltaStr = `${cat.delta > 0 ? '+' : cat.delta < 0 ? '-' : ''}${pdfCurrency(Math.abs(cat.delta))}`;
        setText(doc, cat.delta > 0 ? COLORS.pink : cat.delta < 0 ? COLORS.mint : COLORS.muted);
        doc.text(deltaStr, MARGIN_X + CONTENT_W - 2, cursor.y + 3.9, { align: 'right' });
      } else {
        setText(doc, COLORS.muted);
        doc.text('No prior data', MARGIN_X + CONTENT_W - 2, cursor.y + 3.9, { align: 'right' });
      }
      cursor.y += 5.5;
    });
    cursor.y += 3.5;
  }

  // Separate Section 6: Travel Expenses
  const tr = current.travel;
  cursor.drawSectionHeader(
    '6. Travel Expenses (Separate from Ordinary Finance)',
    `Total in period: ${pdfCurrency(tr.totalTravelExpenses)} | Paid: ${pdfCurrency(tr.paidTravelExpenses)} | Unpaid: ${pdfCurrency(tr.unpaidTravelExpenses)}`,
    COLORS.sky
  );

  if (tr.totalTravelExpenses <= 0) {
    cursor.drawNoteBox('No travel expenses recorded during this period.', COLORS.surface, COLORS.muted);
  } else if (tr.expenseByCategory.length > 0) {
    tr.expenseByCategory.slice(0, 8).forEach((cat) => {
      cursor.ensureSpace(5.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      setText(doc, COLORS.ink);
      doc.text(safePdfText(cat.category).slice(0, 34), MARGIN_X + 2, cursor.y + 3.6);
      setText(doc, COLORS.secondary);
      doc.text(
        `${pdfCurrency(cat.amount)} (${Math.round(cat.sharePercent)}%)`,
        MARGIN_X + CONTENT_W - 2,
        cursor.y + 3.6,
        { align: 'right' }
      );
      cursor.y += 5.4;
    });
    cursor.y += 3;
  }
}

function drawWellnessReadingGardenSections(
  cursor: PdfCursor,
  report: PeriodicReportData,
  gardenProgress: GardenProgress
): void {
  const { current, comparisons } = report;
  const doc = cursor.doc;

  // 7. Workouts & Health
  const hl = current.health;
  cursor.drawSectionHeader(
    '7. Workouts & Health',
    `${hl.totalWorkouts} workout${hl.totalWorkouts === 1 ? '' : 's'} (${hl.totalWorkoutMinutes} min, ${hl.workoutFrequencyPerWeek.toFixed(1)}/wk pace) | ${safePdfText(comparisons.workoutCount.displayText)}`,
    COLORS.pink
  );

  if (hl.loggedDays > 0) {
    cursor.ensureSpace(12);
    cursor.drawNoteBox(
      `Based on ${hl.loggedDays} logged health day${hl.loggedDays === 1 ? '' : 's'}: Avg sleep ${hl.averages.sleepHours.toFixed(1)} hrs | Avg water ${hl.averages.waterCups.toFixed(1)} cups | Avg steps ${Math.round(hl.averages.steps).toLocaleString()} | Avg mindful ${Math.round(hl.averages.mindfulMinutes)} min.`,
      COLORS.pinkSoft,
      COLORS.ink
    );
  } else {
    cursor.drawNoteBox(
      'No daily health metrics logged in this period. Missing health logs are not treated as zero.',
      COLORS.surface,
      COLORS.muted
    );
  }

  // 8. Reading Progress
  const rd = current.reading;
  cursor.drawSectionHeader(
    '8. Reading Progress (Current Library Snapshot)',
    `${rd.completedBooks} finished | ${rd.currentlyReadingBooks} reading now | ${rd.wishlistBooks} up next | ${rd.totalPagesRead.toLocaleString()} cumulative pages read`,
    COLORS.sky
  );
  cursor.drawNoteBox(
    'Book finish dates and daily reading logs are not stored, so totals reflect your current library snapshot rather than completions during this specific period.',
    COLORS.skySoft,
    COLORS.secondary
  );

  // 9. Garden XP & Achievements
  const g = current.gamification;
  cursor.drawSectionHeader(
    '9. Garden XP & Achievements',
    `Level ${g.level} (${g.levelTitle}) | Total ${g.currentXP} XP | ${g.dewDrops} Dew Drops | ${g.unlockedBadgesCount}/${g.totalBadgesCount} badges`,
    COLORS.mint
  );

  const unlockedNames = (gardenProgress.unlockedBadges ?? [])
    .map((id) => BADGE_TITLE_MAP.get(id) ?? id)
    .filter(Boolean);

  const lines: string[] = [
    `Dated XP earned in this period: ${report.gardenDatedXPCurrent} XP (${report.gardenExactXPCurrent} exact, ${report.gardenApproxXPCurrent} approximate) | ${safePdfText(comparisons.gardenDatedXP.displayText)}`,
    `Undated all-time XP (goals, finished books, baseline study): ${g.undatedXP} XP`,
    `Garden plots: ${g.gardenSummary.plantedPlots} planted, ${g.gardenSummary.bloomedPlots} bloomed, ${g.gardenSummary.restingPlots} resting | Watering streak: ${g.wateringStreakDays} days`,
    `Unlocked badges: ${unlockedNames.length > 0 ? unlockedNames.join(', ') : 'None unlocked yet'}`,
  ];

  const wrappedAll = lines.map((l) => doc.splitTextToSize(safePdfText(l), CONTENT_W - 10) as string[]);
  const boxH = 7 + wrappedAll.reduce((sum, l) => sum + l.length * 3.9 + 1.2, 0);
  cursor.ensureSpace(boxH + 3);
  const boxY = cursor.y;
  cursor.drawCardBox(MARGIN_X, boxY, CONTENT_W, boxH, COLORS.mintSoft);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  setText(doc, COLORS.ink);
  let ly = boxY + 5.8;
  wrappedAll.forEach((wl) => {
    doc.text(wl, MARGIN_X + 5, ly);
    ly += wl.length * 3.9 + 1.2;
  });
  cursor.y = boxY + boxH + 4;
}

function applyHeadersAndFooters(doc: JsPDFInstance, report: PeriodicReportData): void {
  const totalPages = doc.getNumberOfPages();
  const reportTitle = report.kind === 'weekly' ? 'Weekly Report' : 'Monthly Report';
  const headerLeft = safePdfText(`MY 2027 - Life Planner | ${reportTitle} | ${report.periodLabel}`);

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    // Running header on continuation pages
    if (p > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      setText(doc, COLORS.brand);
      doc.text(headerLeft, MARGIN_X, 11.5);
      setDraw(doc, COLORS.border);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X, 14, PAGE_W - MARGIN_X, 14);
    }

    // Running footer on every page
    setDraw(doc, COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, PAGE_H - 12.5, PAGE_W - MARGIN_X, PAGE_H - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    setText(doc, COLORS.muted);
    doc.text('MY 2027 - Life Planner | Offline Deterministic Report', MARGIN_X, PAGE_H - 7.8);
    doc.text(`Page ${p} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 7.8, { align: 'right' });
  }
}

// =============================================================================
// Public API (Dynamic Import Keeps Initial App Bundle Lightweight)
// =============================================================================

export async function buildPdfReportDocument(
  input: BuildPdfReportInput
): Promise<PdfReportBuildResult> {
  const { report, goals, gardenProgress, userName, todayISO } = input;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const cursor = new PdfCursor(doc);

  // Page 1 Cover + KPIs + Rule-Based Insights
  drawCoverBanner(cursor, report, userName, todayISO);
  drawSummaryKpiCards(cursor, report);

  drawBulletListCard(
    cursor,
    'Key Observations',
    report.insights.observations,
    'Not enough historical data for comparison.',
    COLORS.brand,
    COLORS.brandSoft
  );
  drawBulletListCard(
    cursor,
    'Positive Achievements',
    report.insights.achievements,
    'Keep checking in on tasks, habits, study blocks, or workouts to unlock highlights for this period.',
    COLORS.mint,
    COLORS.mintSoft
  );
  drawBulletListCard(
    cursor,
    'Areas to Improve',
    report.insights.improvements,
    `No urgent gaps flagged for ${report.periodLabel}.`,
    COLORS.honey,
    COLORS.honeySoft
  );

  // Detailed domain sections (auto-paginating cleanly)
  drawProductivitySection(cursor, report);
  drawStudySection(cursor, report);
  drawHabitsSection(cursor, report);
  drawGoalsSection(cursor, report, goals);
  drawFinanceAndTravelSections(cursor, report);
  drawWellnessReadingGardenSections(cursor, report, gardenProgress);

  applyHeadersAndFooters(doc, report);

  return {
    doc,
    filename: buildPdfReportFilename(report),
    pageCount: doc.getNumberOfPages(),
  };
}

export async function downloadPeriodicPdfReport(
  input: BuildPdfReportInput
): Promise<{ filename: string; pageCount: number }> {
  const { doc, filename, pageCount } = await buildPdfReportDocument(input);
  doc.save(filename);
  return { filename, pageCount };
}
