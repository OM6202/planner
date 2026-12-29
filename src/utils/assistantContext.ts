import type { PlannerState } from '../types/planner';
import { calculateHabitStreak, formatReadableDate, formatTime12h, getLastNDays } from './dateUtils';

const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 } as const;

export function buildPlannerSnapshot(state: PlannerState, todayISO: string): string {
  const last7 = getLastNDays(7, todayISO);
  const completedTasks = state.tasks.filter((t) => t.completed);
  const openTasks = state.tasks.filter((t) => !t.completed);
  const todayTasks = state.tasks.filter((t) => t.dueDate === todayISO);
  const upcomingEvents = state.events
    .filter((e) => e.date >= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    .slice(0, 8);

  const lines: string[] = [];
  lines.push(`User Name: ${state.userName || 'Friend'}`);
  lines.push(`Today's Date: ${todayISO}`);
  lines.push(`Daily Focus Intention: ${state.dailyFocusText || 'Not set'}`);
  lines.push('');

  lines.push(`TASKS (${state.tasks.length} total, ${completedTasks.length} completed, ${openTasks.length} open, ${todayTasks.length} due today):`);
  if (state.tasks.length === 0) {
    lines.push('- No tasks logged.');
  } else {
    openTasks
      .slice()
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.dueDate.localeCompare(b.dueDate))
      .slice(0, 20)
      .forEach((t) => {
        lines.push(`- [Open] "${t.title}" | Priority: ${t.priority} | Category: ${t.category} | Due: ${t.dueDate}${t.dueTime ? ` ${t.dueTime}` : ''}`);
      });
    completedTasks.slice(0, 15).forEach((t) => {
      lines.push(`- [Done] "${t.title}" | Priority: ${t.priority} | Category: ${t.category} | Due: ${t.dueDate}`);
    });
  }
  lines.push('');

  lines.push(`DAILY TIME BLOCKS (${state.timeBlocks.length} total):`);
  if (state.timeBlocks.length === 0) {
    lines.push('- No time blocks scheduled.');
  } else {
    state.timeBlocks.forEach((b) => {
      lines.push(`- ${b.time} (${b.duration}) [${b.done ? 'Done' : 'Pending'}] ${b.title}`);
    });
  }
  lines.push('');

  lines.push(`HABITS (${state.habits.length} total):`);
  if (state.habits.length === 0) {
    lines.push('- No habits tracked.');
  } else {
    state.habits.forEach((h) => {
      const done7 = last7.filter((d) => h.completedDates.includes(d)).length;
      const streak = calculateHabitStreak(h.completedDates, todayISO);
      const doneToday = h.completedDates.includes(todayISO) ? 'yes' : 'no';
      lines.push(`- "${h.title}" | Category: ${h.category} | Last 7 days: ${done7}/${h.targetDaysPerWeek} target | Current streak: ${streak} days | Done today: ${doneToday}`);
    });
  }
  lines.push('');

  lines.push(`STUDY SUBJECTS (${state.studySubjects.length} total):`);
  if (state.studySubjects.length === 0) {
    lines.push('- No study subjects added.');
  } else {
    state.studySubjects.forEach((s) => {
      const remaining = Math.max(0, Math.round((s.targetHours - s.hours) * 10) / 10);
      lines.push(`- ${s.subject}: ${s.hours.toFixed(1)}h logged / ${s.targetHours}h weekly target (${remaining.toFixed(1)}h remaining)`);
    });
  }
  lines.push('');

  lines.push(`2027 GOALS (${state.goals.length} total):`);
  if (state.goals.length === 0) {
    lines.push('- No goals added.');
  } else {
    state.goals.forEach((g) => {
      lines.push(`- "${g.title}" | Category: ${g.category} | Progress: ${g.progress}% | Target Date: ${g.targetDate}`);
    });
  }
  lines.push('');

  lines.push(`UPCOMING EVENTS (${upcomingEvents.length} shown):`);
  if (upcomingEvents.length === 0) {
    lines.push('- No upcoming events.');
  } else {
    upcomingEvents.forEach((e) => {
      lines.push(`- ${e.date} ${e.startTime}${e.endTime ? `-${e.endTime}` : ''}: "${e.title}" (${e.category})`);
    });
  }
  lines.push('');

  const h = state.healthLog;
  lines.push(
    `HEALTH TODAY: Water ${h.waterCups}/${h.waterGoal} cups | Sleep ${h.sleepHours}/${h.sleepGoal} hrs | Exercise ${h.exerciseMinutes}/${h.exerciseGoal} min | Steps ${h.steps}/${h.stepsGoal} | Mindful ${h.mindfulMinutes}/${h.mindfulGoal} min`
  );
  const finishedBooks = state.books.filter((b) => b.status === 'Finished').length;
  const readingBooks = state.books.filter((b) => b.status === 'Reading').map((b) => `"${b.title}" (${b.pagesRead}/${b.totalPages}p)`);
  lines.push(
    `READING: ${finishedBooks}/${state.readingGoal} yearly goal completed${readingBooks.length ? ` | Currently reading: ${readingBooks.join(', ')}` : ''}`
  );

  return lines.join('\n');
}

export function generateDemoReply(prompt: string, state: PlannerState, todayISO: string): string {
  const q = prompt.toLowerCase();
  const last7 = getLastNDays(7, todayISO);
  const openTasks = state.tasks.filter((t) => !t.completed);
  const completedTasks = state.tasks.filter((t) => t.completed);

  // 1. Daily plan
  if (q.includes('daily plan') || q.includes('plan my day') || q.includes("today's plan") || q.includes('todays plan') || q.includes('schedule for today')) {
    const todayTasks = openTasks
      .filter((t) => t.dueDate === todayISO)
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    const todayEvents = state.events
      .filter((e) => e.date === todayISO)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const pendingBlocks = state.timeBlocks.filter((b) => !b.done);
    const pendingHabits = state.habits.filter((h) => !h.completedDates.includes(todayISO));

    const out: string[] = [
      `### Today’s Plan (${formatReadableDate(todayISO)})`,
      state.dailyFocusText ? `**Focus:** ${state.dailyFocusText}` : 'No daily focus set yet in Daily Planner.',
      '',
    ];

    if (todayEvents.length > 0) {
      out.push('**Scheduled Events:**');
      todayEvents.forEach((e) => out.push(`- ${formatTime12h(e.startTime)} — **${e.title}**`));
      out.push('');
    }

    if (pendingBlocks.length > 0) {
      out.push('**Remaining Time Blocks:**');
      pendingBlocks.forEach((b) => out.push(`- ${formatTime12h(b.time)} (${b.duration}) — ${b.title}`));
      out.push('');
    }

    out.push('**Top Open Tasks Due Today:**');
    if (todayTasks.length === 0) {
      out.push('- No open tasks are currently due today.');
    } else {
      todayTasks.forEach((t, idx) =>
        out.push(`${idx + 1}. **${t.title}** (${t.priority} priority${t.dueTime ? ` · ${formatTime12h(t.dueTime)}` : ''})`)
      );
    }

    if (pendingHabits.length > 0) {
      out.push('', '**Habits Still Open Today:**');
      pendingHabits.forEach((h) => out.push(`- ${h.title}`));
    }
    return out.join('\n');
  }

  // 2. Weekly study schedule
  if (q.includes('study') || q.includes('weekly schedule')) {
    if (state.studySubjects.length === 0) {
      return [
        '### Weekly Study Schedule',
        'You do not have any study subjects added in Study Planner yet.',
        '- Add subjects and weekly target hours in **Study Planner**, then ask again for a personalized schedule.',
      ].join('\n');
    }

    const totalTarget = state.studySubjects.reduce((s, x) => s + x.targetHours, 0);
    const totalLogged = state.studySubjects.reduce((s, x) => s + x.hours, 0);
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const remaining = state.studySubjects
      .map((s) => ({ ...s, rem: Math.max(0, Math.round((s.targetHours - s.hours) * 10) / 10) }))
      .sort((a, b) => b.rem - a.rem);

    const out: string[] = [
      '### Suggested Weekly Study Schedule',
      `Based on your real Study Planner data: **${totalLogged.toFixed(1)}h logged** of **${totalTarget.toFixed(1)}h total weekly target**.`,
      '',
      '**Remaining Hours by Subject:**',
      ...remaining.map((s) => `- **${s.subject}:** ${s.rem.toFixed(1)}h remaining (${s.hours.toFixed(1)}/${s.targetHours}h)`),
      '',
      '**Balanced Day-by-Day Template:**',
    ];

    const withRem = remaining.filter((s) => s.rem > 0);
    if (withRem.length === 0) {
      out.push('- You have met all current weekly study targets! Use light review blocks this week.');
    } else {
      days.forEach((day, idx) => {
        const subj = withRem[idx % withRem.length];
        const block = Math.min(1.5, Math.max(0.5, Math.round((subj.rem / 2) * 2) / 2));
        out.push(`- **${day}:** ${subj.subject} — ${block.toFixed(1)}h focused block`);
      });
    }
    return out.join('\n');
  }

  // 3. Task priorities
  if (q.includes('priorit') || q.includes('what should i do') || q.includes('focus next')) {
    if (openTasks.length === 0) {
      return '### Task Priorities\nAll tasks in your Task Manager are currently completed. Add a new task whenever you are ready.';
    }
    const sorted = openTasks
      .slice()
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.dueDate.localeCompare(b.dueDate));
    const out: string[] = [
      '### Recommended Task Priorities',
      `Sorted from your **${openTasks.length} open task${openTasks.length === 1 ? '' : 's'}** by priority and due date:`,
      '',
    ];
    sorted.slice(0, 6).forEach((t, i) => {
      const dueLabel = t.dueDate < todayISO ? `overdue (${t.dueDate})` : t.dueDate === todayISO ? 'due today' : `due ${formatReadableDate(t.dueDate, false)}`;
      out.push(`${i + 1}. **${t.title}** — ${t.priority} priority, ${dueLabel} (${t.category})`);
    });
    return out.join('\n');
  }

  // 4. Summarize completed tasks
  if (q.includes('summar') || q.includes('completed') || q.includes('finished') || q.includes('done task')) {
    if (completedTasks.length === 0) {
      return '### Completed Tasks Summary\nYou have **0 completed tasks** recorded in your Task Manager so far.';
    }
    const byCat = new Map<string, number>();
    completedTasks.forEach((t) => byCat.set(t.category, (byCat.get(t.category) ?? 0) + 1));
    const pct = state.tasks.length > 0 ? Math.round((completedTasks.length / state.tasks.length) * 100) : 0;

    return [
      '### Completed Tasks Summary',
      `You have completed **${completedTasks.length} of ${state.tasks.length} tasks (${pct}%)**.`,
      '',
      '**Completed Items:**',
      ...completedTasks.map((t) => `- **${t.title}** (${t.category} · ${t.priority} priority)`),
      '',
      '**By Category:**',
      ...Array.from(byCat.entries()).map(([cat, count]) => `- ${cat}: ${count}`),
    ].join('\n');
  }

  // 5. Analyze habits
  if (q.includes('habit') || q.includes('streak') || q.includes('routine')) {
    if (state.habits.length === 0) {
      return '### Habit Progress Analysis\nNo habits are currently tracked. Add habits in **Habit Tracker** to analyze streaks and consistency.';
    }
    const analyzed = state.habits.map((h) => {
      const done7 = last7.filter((d) => h.completedDates.includes(d)).length;
      const pct = h.targetDaysPerWeek > 0 ? Math.round((done7 / h.targetDaysPerWeek) * 100) : 0;
      const streak = calculateHabitStreak(h.completedDates, todayISO);
      return { title: h.title, done7, target: h.targetDaysPerWeek, pct, streak, today: h.completedDates.includes(todayISO) };
    });
    const best = analyzed.slice().sort((a, b) => b.pct - a.pct)[0];
    const needsAttention = analyzed.filter((a) => a.done7 < a.target).sort((a, b) => a.pct - b.pct);

    const out: string[] = [
      '### Habit Progress Analysis (Last 7 Days)',
      `Tracking **${state.habits.length} active habit${state.habits.length === 1 ? '' : 's'}**. Strongest consistency: **${best.title}** (${best.done7}/${best.target} days, ${best.streak}-day streak).`,
      '',
      '**All Habits:**',
      ...analyzed.map(
        (a) => `- **${a.title}:** ${a.done7}/${a.target} this week (${a.pct}%) · ${a.streak}-day streak · ${a.today ? 'done today' : 'open today'}`
      ),
    ];
    if (needsAttention.length > 0) {
      out.push(
        '',
        `**Gentle focus:** Try checking in on **${needsAttention[0].title}** first today to keep momentum steady.`
      );
    }
    return out.join('\n');
  }

  // 6. Goals
  if (q.includes('goal') || q.includes('2027') || q.includes('milestone')) {
    if (state.goals.length === 0) {
      return '### 2027 Goals Overview\nYou have no personal goals listed yet. Add goals in the **Goals** module to track progress here.';
    }
    const avg = Math.round(state.goals.reduce((s, g) => s + g.progress, 0) / state.goals.length);
    const highest = state.goals.slice().sort((a, b) => b.progress - a.progress)[0];
    const lowest = state.goals.slice().sort((a, b) => a.progress - b.progress)[0];
    return [
      '### Personal 2027 Goals Snapshot',
      `Average progress across **${state.goals.length} goals**: **${avg}%**.`,
      '',
      ...state.goals.map(
        (g) => `- **${g.title}** (${g.category}) — **${g.progress}%** · Target: ${formatReadableDate(g.targetDate)}`
      ),
      '',
      `Leading milestone: **${highest.title}** (${highest.progress}%). Earliest opportunity for a small step: **${lowest.title}** (${lowest.progress}%).`,
    ].join('\n');
  }

  // 7. Productivity improvements
  if (q.includes('productiv') || q.includes('improve') || q.includes('tip') || q.includes('advice')) {
    const overdueCount = openTasks.filter((t) => t.dueDate < todayISO).length;
    const highOpen = openTasks.filter((t) => t.priority === 'High').length;
    const h = state.healthLog;
    const tips: string[] = [];

    if (highOpen > 0) {
      tips.push(`- You have **${highOpen} open High-priority task${highOpen === 1 ? '' : 's'}** — tackle one during your first uninterrupted time block.`);
    }
    if (overdueCount > 0) {
      tips.push(`- **${overdueCount} open task${overdueCount === 1 ? '' : 's'}** have past due dates — reschedule or close them so today’s view stays calm.`);
    }
    if (h.waterCups < h.waterGoal) {
      tips.push(`- Hydration check: **${h.waterCups}/${h.waterGoal} cups** logged today — a quick glass of water pairs well with your next break.`);
    }
    if (state.timeBlocks.length === 0) {
      tips.push('- Adding even 2–3 short time blocks in **Daily Planner** helps anchor deep work around meetings.');
    }
    const pendingStudy = state.studySubjects.filter((s) => s.hours < s.targetHours);
    if (pendingStudy.length > 0) {
      tips.push(`- **${pendingStudy[0].subject}** has ${(pendingStudy[0].targetHours - pendingStudy[0].hours).toFixed(1)}h left this week — split it into two short 45-minute sessions.`);
    }
    if (tips.length === 0) {
      tips.push('- Your planner looks balanced right now! Keep protecting short breaks between focus blocks.');
    }

    return ['### Productivity Suggestions (From Your Real Data)', ...tips].join('\n');
  }

  // Fallback general overview strictly from real state
  const studyTotal = state.studySubjects.reduce((s, x) => s + x.hours, 0);
  return [
    '### Planner Snapshot (Demo Mode)',
    'Here is what I currently see in your **MY 2027** workspace:',
    `- **Tasks:** ${completedTasks.length} completed, ${openTasks.length} open`,
    `- **Habits:** ${state.habits.length} tracked`,
    `- **Study time logged:** ${studyTotal.toFixed(1)}h across ${state.studySubjects.length} subjects`,
    `- **Goals:** ${state.goals.length} active 2027 goals`,
    '',
    'Try asking me to **create today’s plan**, **suggest task priorities**, **generate a weekly study schedule**, **summarize completed tasks**, **analyze habit progress**, **suggest productivity improvements**, or **review your goals**.',
  ].join('\n');
}
